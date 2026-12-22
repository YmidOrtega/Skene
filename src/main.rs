//! `skene servicio` cuida el motor; todo lo demás le habla por un socket
//! privado, incluida la extensión, que avisa cuándo el fondo se ve.

mod biblioteca;
mod motor;
mod raton;
mod rutas;
mod sonido;

use std::{
    env, fs,
    io::{BufRead, BufReader, Cursor, Read, Write},
    os::unix::net::{UnixListener, UnixStream},
    process::{Command, ExitCode},
    thread,
    time::Duration,
};

use motor::Motor;
use rutas::{Rutas, enchufe};

const AYUDA: &str = "\
skene: los fondos de Wallpaper Engine, detrás de GNOME

  skene lista [palabras]   tus fondos
  skene pon <id|palabras>  cambia el fondo
  skene quita              vuelve a tu fondo de GNOME
  skene pausa | sigue      lo congela o lo reanuda
  skene sonido si | no     el del fondo; tu música lo mueve igual
  skene estado             qué hace ahora
  skene servicio           lo que arranca systemd";

fn main() -> ExitCode {
    let args: Vec<String> = env::args().skip(1).collect();
    let resto = args.get(1..).unwrap_or_default().join(" ");
    let salida = match args.first().map(String::as_str) {
        Some("servicio") => servicio().map(|()| String::new()),
        Some("lista") => lista(&resto),
        Some("pon") => pon(&resto),
        Some(o @ ("quita" | "pausa" | "sigue" | "estado")) => pedir(o),
        Some("sonido") => pedir(&format!("sonido {resto}")),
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

fn lista(consulta: &str) -> Result<String, String> {
    let fondos = biblioteca::leer(&Rutas::buscar()?.taller);
    Ok(renglones(biblioteca::buscar(&fondos, consulta)))
}

fn pon(consulta: &str) -> Result<String, String> {
    if consulta.is_empty() {
        return Err("dime cuál: `skene pon frieren`".into());
    }
    let fondos = biblioteca::leer(&Rutas::buscar()?.taller);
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
    motor: Option<(String, Motor)>,
    visto: bool,
    pausa: bool,
    llego: bool,
    turno: u32,
}

impl Servicio {
    fn abrir(&mut self, id: &str) -> Result<(), String> {
        // Sin la extensión sería una ventana a pantalla completa, sin botón de
        // cerrar, encima de todo lo tuyo.
        if !extension_viva() {
            return Err("la extensión de GNOME no está activa: gnome-extensions enable skene@ymid \
                        (si es nueva, cierra sesión y vuelve a entrar)"
                .into());
        }
        let fondo = biblioteca::uno(&self.rutas.taller.join(id))
            .ok_or_else(|| format!("ya no tienes el fondo {id}"))?;
        self.cerrar();
        self.motor = Some((id.to_owned(), Motor::abrir(&self.rutas, &fondo)?));
        self.visto = true;
        self.pausa = false;
        self.llego = false;
        self.turno += 1;
        Ok(())
    }

    /// Rara vez el motor abre y su ventana no llega a GNOME. La extensión avisa
    /// en cuanto la tiene: si no lo hizo, se reabre, una sola vez.
    fn vigilar(&self) {
        let orden = format!("llego {}", self.turno);
        thread::spawn(move || {
            thread::sleep(PACIENCIA);
            let _ = pedir(&orden);
        });
    }

    fn cerrar(&mut self) {
        if let Some((_, motor)) = self.motor.take() {
            motor.cerrar();
        }
    }

    fn vivo(&mut self) -> bool {
        self.motor.as_mut().is_some_and(|(_, m)| m.vivo())
    }

    fn acomodar(&mut self) {
        let quieto = self.pausa || !self.visto;
        if let Some((_, motor)) = &mut self.motor {
            motor.aquietar(&self.rutas, quieto);
        }
    }

    fn atender(&mut self, orden: &str) -> Result<String, String> {
        match orden.split_once(' ').unwrap_or((orden, "")) {
            ("pon", id) if !id.is_empty() && id.bytes().all(|b| b.is_ascii_digit()) => {
                self.abrir(id)?;
                self.vigilar();
                self.rutas.guardar(id)?;
            }
            ("quita", _) => {
                self.cerrar();
                self.rutas.guardar("")?;
            }
            ("hola", _) => {
                if !self.vivo()
                    && let Some(id) = self.rutas.guardado()
                {
                    self.abrir(&id)?;
                    self.vigilar();
                }
            }
            ("adios", _) => self.cerrar(),
            ("visto", v) => {
                self.llego = true;
                self.visto = v == "1";
                self.acomodar();
            }
            ("llego", turno) => {
                if turno == self.turno.to_string()
                    && !self.llego
                    && !self.pausa
                    && let Some((id, _)) = &self.motor
                {
                    let id = id.clone();
                    eprintln!("skene: la ventana de {id} no llegó: lo reabro");
                    self.abrir(&id)?;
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
                    && let Some((id, _)) = &self.motor
                {
                    let id = id.clone();
                    self.abrir(&id)?;
                    self.vigilar();
                }
            }
            ("sonido", _) => return Err("dime `skene sonido si` o `skene sonido no`".into()),
            ("catalogo", _) => {
                let vivo = self.vivo();
                let puesto = self.motor.as_ref().filter(|_| vivo).map_or("", |(id, _)| id);
                let fondos = biblioteca::leer(&self.rutas.taller);
                return Ok(format!("{puesto}{}", biblioteca::catalogo(&fondos)));
            }
            ("estado", _) => {
                let vivo = self.vivo();
                return Ok(match &self.motor {
                    None => "sin fondo".into(),
                    Some((id, _)) if !vivo => format!("{id} se cerró: mira motor.log"),
                    Some((id, _)) if self.pausa => format!("{id} en pausa"),
                    Some((id, _)) if !self.llego => format!("{id} abriéndose"),
                    Some((id, _)) if !self.visto => format!("{id} congelado: no se ve"),
                    Some((id, _)) => format!("{id} a la vista"),
                });
            }
            _ => return Err(format!("no entiendo «{orden}»")),
        }
        Ok(String::new())
    }
}

fn extension_viva() -> bool {
    Command::new("gnome-extensions")
        .args(["info", "skene@ymid"])
        .env("LC_ALL", "C")
        .output()
        .is_ok_and(|s| String::from_utf8_lossy(&s.stdout).contains("State: ACTIVE"))
}

fn servicio() -> Result<(), String> {
    let camino = enchufe();
    if UnixStream::connect(&camino).is_ok() {
        return Err("ya hay un servicio andando".into());
    }
    let _ = fs::remove_file(&camino);
    rustix::process::umask(rustix::fs::Mode::from_raw_mode(0o077));
    let oido = UnixListener::bind(&camino).map_err(|e| format!("no pude abrir el socket: {e}"))?;

    let mut s = Servicio { rutas: Rutas::buscar()?, motor: None, visto: true, pausa: false, llego: false, turno: 0 };
    // Si la extensión aún no está (al iniciar sesión), ella saludará.
    if extension_viva()
        && let Err(e) = s.atender("hola")
    {
        eprintln!("skene: {e}");
    }
    for conexion in oido.incoming().flatten() {
        let _ = conexion.set_read_timeout(Some(Duration::from_secs(2)));
        let mut linea = String::new();
        let mut lector = BufReader::new((&conexion).take(256));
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
