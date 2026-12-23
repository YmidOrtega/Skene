//! `skene servicio` cuida el motor; todo lo demás le habla por un socket
//! privado, incluida la extensión, que avisa cuándo el fondo se ve.

mod biblioteca;
mod bus;
mod json;
mod motor;
mod programas;
mod raton;
mod rutas;
#[cfg_attr(feature = "rust", path = "../rust/sistema.rs")]
mod sistema;
mod sonido;
mod turno;

use std::{
    env, fs,
    io::{BufRead, BufReader, Cursor, Read, Write},
    os::unix::net::{UnixListener, UnixStream},
    process::ExitCode,
    thread,
    time::{Duration, Instant},
};

use bus::Bus;
use motor::Motor;
use programas::Programas;
use rutas::{Rutas, enchufe};
use turno::{Baraja, Rota, Vista};

const AYUDA: &str = "\
skene: los fondos de Wallpaper Engine, detrás de GNOME

  skene lista [palabras]   tus fondos
  skene pon <id|palabras>  cambia el fondo
  skene otro [palabras]    uno al azar, sin repetir
  skene rota 30m [palabras]  cambia solo: 30m, 2h, 1d; `rota no` lo apaga
  skene quita              vuelve a tu fondo de GNOME
  skene pausa | sigue      lo congela o lo reanuda
  skene sonido si | no     el del fondo; tu música lo mueve igual
  skene imagenes <carpeta> de dónde salen tus imágenes del carrusel
  skene atajo <teclas>     el del carrusel: '<Super><Shift>w'
  skene estado             qué hace ahora
  skene servicio           lo que arranca systemd";

fn main() -> ExitCode {
    let args: Vec<String> = env::args().skip(1).collect();
    let resto = args.get(1..).unwrap_or_default().join(" ");
    let salida = match args.first().map(String::as_str) {
        Some("servicio") => servicio().map(|()| String::new()),
        Some("lista") => Ok(lista(&resto)),
        Some("pon") => pon(&resto),
        Some(o @ ("quita" | "pausa" | "sigue" | "estado")) => pedir(o),
        Some("imagenes") => imagenes(&resto),
        Some("falta") => Ok(Rutas::buscar().falta().unwrap_or_default().to_owned()),
        Some(o @ ("sonido" | "rota" | "otro" | "atajo")) => pedir(&format!("{o} {resto}")),
        None | Some("ayuda" | "--help" | "-h") => Ok(AYUDA.to_owned()),
        Some(otra) => Err(format!("no conozco «{otra}»\n\n{AYUDA}")),
    };
    match salida {
        Ok(texto) => {
            if !texto.is_empty() {
                // Un `| head` que cierra antes no es un error.
                let _ = writeln!(std::io::stdout(), "{texto}");
            }
            ExitCode::SUCCESS
        }
        Err(e) => {
            eprintln!("skene: {e}");
            ExitCode::FAILURE
        }
    }
}

fn renglones<'a>(fondos: impl IntoIterator<Item = &'a biblioteca::Fondo>) -> String {
    fondos
        .into_iter()
        .map(|f| format!("{:<11} {:<7} {}", f.id, f.tipo.nombre(), f.titulo))
        .collect::<Vec<_>>()
        .join("\n")
}

fn lista(consulta: &str) -> String {
    let fondos = biblioteca::leer(&Rutas::buscar().taller);
    renglones(biblioteca::buscar(&fondos, consulta))
}

fn pon(consulta: &str) -> Result<String, String> {
    if consulta.is_empty() {
        return Err("dime cuál: `skene pon frieren`".into());
    }
    let fondos = biblioteca::leer(&Rutas::buscar().taller);
    match biblioteca::buscar(&fondos, consulta).as_slice() {
        [] => Err(format!("ningún fondo tuyo se llama «{consulta}»")),
        [f] => pedir(&format!("pon {}", f.id)).map(|_| f.titulo.clone()),
        varios => Err(format!(
            "hay {} que coinciden; usa el número:\n{}",
            varios.len(),
            renglones(varios.iter().copied())
        )),
    }
}

/// La ruta se completa aquí: el servicio no sabe en qué carpeta estás.
fn imagenes(carpeta: &str) -> Result<String, String> {
    let ruta = match carpeta {
        "" => String::new(),
        r => fs::canonicalize(r)
            .map_err(|e| format!("{r}: {e}"))?
            .to_str()
            .ok_or("esa ruta tiene letras que no sé leer")?
            .to_owned(),
    };
    pedir(&format!("imagenes {ruta}"))
}

fn pedir(orden: &str) -> Result<String, String> {
    let mut s = UnixStream::connect(enchufe())
        .map_err(|_| "el servicio no está: systemctl --user start skene")?;
    let _ = s.set_read_timeout(Some(Duration::from_secs(60)));
    writeln!(s, "{orden}").map_err(|e| e.to_string())?;
    let mut respuesta = String::new();
    s.read_to_string(&mut respuesta).map_err(|e| format!("el servicio no respondió: {e}"))?;
    match respuesta.trim_end().split_once(' ') {
        Some(("mal", por)) => Err(por.to_owned()),
        Some((_, texto)) => Ok(texto.to_owned()),
        None => Ok(String::new()),
    }
}

/// Una ventana normal tarda de uno a seis segundos.
const PACIENCIA: Duration = Duration::from_secs(12);

struct Servicio {
    rutas: Rutas,
    programas: Programas,
    motor: Option<(String, Motor)>,
    vista: Vista,
    pausa: bool,
    llego: bool,
    turno: u32,
    estrenado: bool,
    /// Desde cuándo está puesto, y lo que ya llevaba al arrancar.
    desde: Instant,
    llevaba: Duration,
    baraja: Baraja,
}

fn avisar(tras: Duration, orden: String) {
    thread::spawn(move || {
        thread::sleep(tras);
        let _ = pedir(&orden);
    });
}

impl Servicio {
    fn abrir(&mut self, id: &str) -> Result<(), String> {
        self.abrir_con(id, true)
    }

    fn abrir_con(&mut self, id: &str, audio: bool) -> Result<(), String> {
        // Sin la extensión sería una ventana a pantalla completa, sin botón de
        // cerrar, encima de todo lo tuyo.
        if !extension_viva() {
            return Err("la extensión de GNOME no está activa: gnome-extensions enable skene@ymid \
                        (si es nueva, cierra sesión y vuelve a entrar)"
                .into());
        }
        if self.rutas.falta().is_some() {
            self.rutas = Rutas::buscar();
        }
        if let Some(falta) = self.rutas.falta() {
            return Err(falta.into());
        }
        let fondo = biblioteca::uno(&self.rutas.taller.join(id))
            .ok_or_else(|| format!("ya no tienes el fondo {id}"))?;
        self.cerrar();
        self.motor = Some((id.to_owned(), Motor::abrir(&self.rutas, &fondo, audio, &mut self.programas)?));
        self.vista = Vista::Libre;
        self.pausa = false;
        self.llego = false;
        self.estrenado = false;
        self.turno += 1;
        Ok(())
    }

    /// Rara vez el motor abre y su ventana no llega a GNOME. La extensión avisa
    /// en cuanto la tiene: si no lo hizo, se reabre, una sola vez.
    fn vigilar(&self) {
        avisar(PACIENCIA, format!("llego {}", self.turno));
    }

    fn poner(&mut self, id: &str) -> Result<(), String> {
        self.abrir(id)?;
        self.vigilar();
        self.contar(Duration::ZERO);
        self.rutas.guardar(id)
    }

    fn rota(&self) -> Option<Rota> {
        Rota::de(&self.rutas.leer("rota")?)
    }

    fn contar(&mut self, lleva: Duration) {
        self.desde = Instant::now();
        self.llevaba = lleva;
        if let Some(r) = self.rota()
            && self.motor.is_some()
        {
            avisar(r.cada.saturating_sub(lleva), "toca".into());
        }
    }

    fn otro(&mut self, palabras: &str) -> Result<String, String> {
        let fondos = biblioteca::leer(&self.rutas.taller);
        let puesto = self.motor.as_ref().map(|(id, _)| id.as_str());
        let elegido = self
            .baraja
            .sacar(&fondos, palabras, puesto, turno::azar())
            .ok_or("no hay otro que poner")?;
        self.poner(&elegido.id)?;
        Ok(elegido.titulo.clone())
    }

    fn rotar(&mut self, avisado: bool) {
        let Some(r) = self.rota() else { return };
        let lleva = self.llevaba + self.desde.elapsed();
        if !decision::cambia(
            lleva.as_millis() as u64,
            r.cada.as_millis() as u64,
            turno::GRACIA.as_millis() as u64,
            self.vista == Vista::Tapado,
            self.vista.se_ve(),
            self.pausa,
            self.estrenado,
        ) {
            // Un aviso viejo encuentra un plazo nuevo, y no insiste.
            if avisado && lleva >= r.cada && lleva < r.cada + turno::GRACIA {
                avisar(r.cada + turno::GRACIA - lleva, "toca".into());
            }
            return;
        }
        if let Err(e) = self.otro(&r.palabras) {
            eprintln!("skene: no pude cambiar solo: {e}");
            self.contar(Duration::ZERO);
        }
    }

    fn cerrar(&mut self) {
        if let Some((_, motor)) = self.motor.take() {
            motor.cerrar(&mut self.programas);
        }
    }

    fn vivo(&mut self) -> bool {
        match &self.motor {
            Some((_, m)) => m.vivo(&mut self.programas),
            None => false,
        }
    }

    fn acomodar(&mut self) {
        let quieto = self.pausa || self.vista != Vista::Libre;
        if let Some((_, motor)) = &mut self.motor {
            motor.aquietar(quieto, &mut self.programas);
        }
    }

    fn atender(&mut self, orden: &str) -> Result<String, String> {
        match orden.split_once(' ').unwrap_or((orden, "")) {
            ("pon", id) if !id.is_empty() && id.bytes().all(|b| b.is_ascii_digit()) => {
                self.poner(id)?;
            }
            ("quita", _) => {
                self.cerrar();
                self.contar(Duration::ZERO);
                self.rutas.guardar("")?;
            }
            ("hola", _) => {
                if !self.vivo()
                    && let Some(id) = self.rutas.guardado()
                {
                    self.abrir(&id)?;
                    self.vigilar();
                    self.contar(self.rutas.puesto_hace());
                }
            }
            ("adios", _) => self.cerrar(),
            ("visto", v) => {
                self.llego = true;
                self.vista = Vista::de(v);
                self.estrenado |= self.vista.se_ve();
                self.acomodar();
                if self.vista == Vista::Tapado && self.motor.is_some() {
                    self.rotar(false);
                }
            }
            ("toca", _) => {
                if self.motor.is_some() {
                    self.rotar(true);
                }
            }
            ("otro", palabras) => return self.otro(palabras),
            ("rota", "") => {
                return Ok(self.rutas.leer("rota").unwrap_or_else(|| "no rota".into()));
            }
            ("rota", v) => {
                let v = if v == "no" { "" } else { v };
                if !v.is_empty() && Rota::de(v).is_none() {
                    return Err("dime cada cuánto: `skene rota 30m`, `2h`, `1d` o `no`".into());
                }
                self.rutas.escribir("rota", v)?;
                self.contar(Duration::ZERO);
            }
            ("imagenes", ruta) => self.rutas.escribir("imagenes", ruta)?,
            ("atajo", teclas) => self.rutas.escribir("atajo", teclas)?,
            ("llego", turno) => {
                if turno == self.turno.to_string()
                    && !self.llego
                    && !self.pausa
                    && let Some((id, _)) = &self.motor
                {
                    let id = id.clone();
                    eprintln!("skene: la ventana de {id} no llegó: lo reabro, mudo por si es el audio");
                    self.abrir_con(&id, false)?;
                }
            }
            ("pausa", _) => {
                self.pausa = true;
                self.acomodar();
            }
            ("sigue", _) => {
                self.pausa = false;
                self.acomodar();
            }
            ("sonido", v @ ("si" | "sí" | "no")) => {
                self.rutas.sonar(v != "no")?;
                if self.vivo()
                    && let Some((id, motor)) = &self.motor
                    && !motor.sonar(v != "no", &mut self.programas)
                {
                    let id = id.clone();
                    self.abrir(&id)?;
                    self.vigilar();
                }
                // Un fondo recién abierto quizá no había empezado a sonar.
                if v == "no" {
                    avisar(Duration::from_secs(3), "callado".into());
                }
            }
            ("callado", _) => {
                if !self.rutas.suena()
                    && let Some((_, motor)) = &self.motor
                {
                    motor.sonar(false, &mut self.programas);
                }
            }
            ("sonido", _) => return Err("dime `skene sonido si` o `skene sonido no`".into()),
            ("fondos", _) => {
                let vivo = self.vivo();
                let puesto = self.motor.as_ref().filter(|_| vivo).map_or("", |(id, _)| id);
                let animados = biblioteca::catalogo(&biblioteca::leer(&self.rutas.taller));
                let imagenes = biblioteca::imagenes(&self.rutas.imagenes());
                return Ok(format!("{puesto}{imagenes}{animados}"));
            }
            ("ajustes", _) => {
                let vivo = self.vivo();
                return Ok(format!(
                    "rota\t{}\nsonido\t{}\npausa\t{}\nimagenes\t{}\natajo\t{}\nfalta\t{}",
                    self.rutas.leer("rota").unwrap_or_default(),
                    if self.rutas.suena() { "si" } else { "no" },
                    if !vivo { "" } else if self.pausa { "si" } else { "no" },
                    self.rutas.imagenes().display(),
                    self.rutas.leer("atajo").unwrap_or_default(),
                    self.rutas.falta().unwrap_or_default(),
                ));
            }
            ("estado", _) => {
                let vivo = self.vivo();
                return Ok(match &self.motor {
                    None => "sin fondo".into(),
                    Some((id, _)) if !vivo => format!("{id} se cerró: mira motor.log"),
                    Some((id, _)) if self.pausa => format!("{id} en pausa"),
                    Some((id, _)) if !self.llego => format!("{id} abriéndose"),
                    Some((id, _)) if self.vista == Vista::Quieto => {
                        format!("{id} quieto: ahorro de energía o animaciones apagadas")
                    }
                    Some((id, _)) if !self.vista.se_ve() => format!("{id} congelado: no se ve"),
                    Some((id, _)) => format!("{id} a la vista"),
                });
            }
            _ => return Err(format!("no entiendo «{orden}»")),
        }
        Ok(String::new())
    }
}

/// Directo a GNOME: `gnome-extensions` calla en los viejos y tarda en los nuevos.
fn extension_viva() -> bool {
    Bus::abrir(sistema::quien(), None).is_ok_and(|mut b| b.extension("skene@ymid"))
}

fn servicio() -> Result<(), String> {
    let camino = enchufe();
    if UnixStream::connect(&camino).is_ok() {
        return Err("ya hay un servicio andando".into());
    }
    let _ = fs::remove_file(&camino);
    sistema::privado();
    let oido = UnixListener::bind(&camino).map_err(|e| format!("no pude abrir el socket: {e}"))?;

    let mut s = Servicio {
        rutas: Rutas::buscar(),
        programas: Programas::default(),
        motor: None,
        vista: Vista::Libre,
        pausa: false,
        llego: false,
        turno: 0,
        estrenado: false,
        desde: Instant::now(),
        llevaba: Duration::ZERO,
        baraja: Baraja::default(),
    };
    // Si la extensión aún no está (al iniciar sesión), ella saludará.
    if extension_viva()
        && let Err(e) = s.atender("hola")
    {
        eprintln!("skene: {e}");
    }
    for conexion in oido.incoming().flatten() {
        let _ = conexion.set_read_timeout(Some(Duration::from_secs(2)));
        let mut linea = String::new();
        let mut lector = BufReader::new((&conexion).take(4096));
        if lector.read_line(&mut linea).is_err() {
            continue;
        }
        if linea.trim() == "raton" {
            let _ = conexion.set_read_timeout(None);
            // Los primeros pudieron llegar pegados al saludo.
            let ya = Cursor::new(lector.buffer().to_vec());
            thread::spawn(move || raton::seguir(BufReader::new(ya.chain(conexion))));
            continue;
        }
        let respuesta = match s.atender(linea.trim()) {
            Ok(t) => format!("bien {t}"),
            Err(e) => format!("mal {e}"),
        };
        let _ = writeln!(&conexion, "{respuesta}");
    }
    Ok(())
}
