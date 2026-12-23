//! Los dos motores, encerrados: Wallpaper Engine bajo Proton para las escenas y
//! GStreamer para los videos. Sin internet y sin ver tu carpeta personal: los
//! fondos los hacen desconocidos; esta es la pared.

use std::{
    env, fs,
    io::Write,
    os::unix::fs::symlink,
    path::Path,
    thread::sleep,
    time::Duration,
};

use crate::{
    biblioteca::{Fondo, Tipo},
    json::{self, Json},
    programas::Programas,
    rutas::{APP, Rutas, ejecucion},
    sistema,
    sonido::Puerta,
};

pub const VENTANA: &str = "skene-fondo";

/// Las paredes de la caja: sin red, sin ver otros procesos ni su memoria, y se
/// cae con Skene. Son el serial del sello del README.
const PAREDES: &str =
    "--unshare-net --unshare-pid --unshare-ipc --die-with-parent --new-session";

const MOTOR: &str = "motor";

/// Con esto las pruebas reconocen lo que quedó vivo.
const MARCA: &str = "SKENE_CAJA";

/// La orden que se va armando para la caja.
struct Caja {
    orden: Vec<String>,
}

impl Caja {
    fn arg(&mut self, a: &str) -> &mut Self {
        self.orden.push(a.to_owned());
        self
    }

    fn args(&mut self, todos: &[&str]) -> &mut Self {
        for a in todos {
            self.arg(a);
        }
        self
    }

    fn ruta(&mut self, r: &Path) -> &mut Self {
        self.orden.push(r.display().to_string());
        self
    }

    fn env(&mut self, nombre: &str, valor: &str) -> &mut Self {
        self.args(&["--setenv", nombre, valor])
    }

    fn env_ruta(&mut self, nombre: &str, valor: &Path) -> &mut Self {
        self.args(&["--setenv", nombre]).ruta(valor)
    }
}

/// Un espejo de enlaces al Wallpaper Engine de Steam, con ajustes propios: así
/// se actualiza solo y no toca los tuyos.
fn espejo(r: &Rutas) -> Result<(), String> {
    let motor = r.motor();
    let error = |e: std::io::Error| format!("no pude preparar el motor: {e}");
    fs::create_dir_all(&motor).map_err(error)?;
    for viejo in fs::read_dir(&motor).map_err(error)?.flatten() {
        if viejo.path().is_symlink() {
            fs::remove_file(viejo.path()).map_err(error)?;
        }
    }
    for e in fs::read_dir(&r.original).map_err(error)?.flatten() {
        let nombre = e.file_name();
        if nombre == "config.json" || nombre == "config_backups" {
            continue;
        }
        let destino = motor.join(&nombre);
        if !destino.exists() {
            symlink(e.path(), destino).map_err(error)?;
        }
    }
    Ok(())
}

fn a_windows(ruta: &Path) -> String {
    format!("Z:{}", ruta.display()).replace('/', "\\")
}

fn ver(c: &mut Caja, ruta: &Path) {
    c.arg("--ro-bind-try").ruta(ruta).ruta(ruta);
}

fn caja(r: &Rutas, entorno: &[&str]) -> Caja {
    let mut c = Caja { orden: vec!["/usr/bin/bwrap".to_owned()] };
    for pared in PAREDES.split(' ') {
        c.arg(pared);
    }
    c.args(&["--ro-bind", "/", "/", "--dev", "/dev", "--proc", "/proc"]);
    // De los dispositivos, solo la tarjeta gráfica: ni cámara ni teclado.
    c.args(&["--dev-bind-try", "/dev/dri", "/dev/dri"]);
    for e in fs::read_dir("/dev").into_iter().flatten().flatten() {
        if e.file_name().to_string_lossy().starts_with("nvidia") {
            c.arg("--dev-bind-try").ruta(&e.path()).ruta(&e.path());
        }
    }
    for vacia in ["/tmp", "/home", "/root", "/mnt", "/media", "/run/user", "/var/tmp"] {
        if Path::new(vacia).exists() {
            c.args(&["--tmpfs", vacia]);
        }
    }
    c.arg("--clearenv").env("PATH", "/usr/bin:/bin").env_ruta(MARCA, &r.propia);
    for v in ["LANG", "XDG_RUNTIME_DIR"].iter().chain(entorno) {
        if let Ok(valor) = env::var(v) {
            c.env(v, &valor);
        }
    }
    c
}

fn caja_proton(r: &Rutas, puerta: Option<&Puerta>) -> Caja {
    let mut c = caja(r, &["DISPLAY", "XAUTHORITY"]);
    // De Steam, solo las piezas: nunca `config`, donde vive tu sesión.
    for pieza in ["linux64", "linux32", "legacycompat"] {
        ver(&mut c, &r.steam.join(pieza));
    }
    for ruta in [&r.proton, &r.original, &r.taller] {
        ver(&mut c, ruta);
    }
    // Proton toma este candado aunque no vaya a escribir nada.
    let candado = r.proton.join("dist.lock");
    c.arg("--bind-try").ruta(&candado).ruta(&candado);
    c.arg("--bind").ruta(&r.propia).ruta(&r.propia);
    ver(&mut c, Path::new("/tmp/.X11-unix"));
    if let Ok(x) = env::var("XAUTHORITY") {
        ver(&mut c, Path::new(&x));
    }
    oir(&mut c, puerta);
    c.env_ruta("HOME", &r.propia.join("casa"))
        .env_ruta("STEAM_COMPAT_DATA_PATH", &r.prefijo())
        .env_ruta("STEAM_COMPAT_CLIENT_INSTALL_PATH", &r.steam)
        .env("SteamAppId", APP)
        .env("SteamGameId", APP)
        .env("PROTON_USE_XALIA", "0")
        .env_ruta("DXVK_STATE_CACHE_PATH", &r.propia)
        // Wine busca controles de juego mil veces por segundo. Un fondo no los usa.
        .env("WINEDLLOVERRIDES", "winebus.sys,winehid.sys,wineusb.sys,winebth.sys=")
        .env("WINEDEBUG", "-all,err+all")
        .arg("--chdir")
        .ruta(&r.motor());
    c
}

fn oir(c: &mut Caja, puerta: Option<&Puerta>) {
    if let Some(p) = puerta {
        ver(c, p.enchufe());
        c.env("PULSE_SERVER", &format!("unix:{}", p.enchufe().display()));
    }
}

/// El video solo ve su archivo y Wayland, que no deja mirar otras ventanas.
fn caja_video(r: &Rutas, archivo: &Path, puerta: Option<&Puerta>) -> Caja {
    let mut c = caja(r, &["WAYLAND_DISPLAY"]);
    ver(&mut c, archivo);
    if let (Ok(dir), Ok(w)) = (env::var("XDG_RUNTIME_DIR"), env::var("WAYLAND_DISPLAY")) {
        ver(&mut c, &Path::new(&dir).join(w));
    }
    // El catálogo de GStreamer, solo para leer: revisarlo cuesta dos segundos.
    if let Ok(casa) = env::var("HOME") {
        let catalogo = Path::new(&casa).join(".cache/gstreamer-1.0/registry.x86_64.bin");
        if catalogo.is_file() {
            ver(&mut c, &catalogo);
            c.env_ruta("GST_REGISTRY", &catalogo).env("GST_REGISTRY_UPDATE", "no");
        }
    }
    oir(&mut c, puerta);
    // OpenGL de escritorio: el de móviles no comparte memoria con el decodificador.
    c.env("GST_GL_API", "opengl3").env("GST_GL_PLATFORM", "egl");
    // Sin una lengua UTF-8, gjs no sabe leer ni su propio guion.
    c.env("LC_ALL", "C.UTF-8").env("HOME", "/tmp");
    c.args(&["--chdir", "/tmp", "--", "gjs", "-c", include_str!("video.js")]);
    let (ancho, alto) = pantalla();
    c.ruta(archivo).args(&[VENTANA, &ancho.to_string(), &alto.to_string()]);
    if puerta.is_some() {
        c.arg("suena");
    }
    c
}

fn preparar(r: &Rutas) -> Result<(), String> {
    let error = |e: std::io::Error| format!("no pude preparar la carpeta de Skene: {e}");
    fs::create_dir_all(r.prefijo()).map_err(error)?;
    let puntos = r.propia.join("casa/.steam");
    fs::create_dir_all(&puntos).map_err(error)?;
    for (nombre, destino) in [("sdk64", "linux64"), ("sdk32", "linux32")] {
        let enlace = puntos.join(nombre);
        let _ = fs::remove_file(&enlace);
        symlink(r.steam.join(destino), enlace).map_err(error)?;
    }
    espejo(r)?;
    ritmo(r)
}

const CUADROS: &str = "30";

/// El motor viene a 15 cuadros por segundo: poco para seguir al ratón. Se cambia
/// en los ajustes de Skene; los de tu Wallpaper Engine quedan como estén.
fn ritmo(r: &Rutas) -> Result<(), String> {
    let ruta = r.motor().join("config.json");
    // La primera vez no existe: lo crea el motor, y se ajusta a la siguiente.
    let Ok(texto) = fs::read_to_string(&ruta) else { return Ok(()) };
    let Some(mut json) = json::leer(&texto) else { return Ok(()) };
    let mut fps = Some(&mut json);
    for clave in ["steamuser", "general", "user", "fps"] {
        fps = fps.and_then(|j| j.campo_mut(clave));
    }
    let Some(fps) = fps else { return Ok(()) };
    if fps.numero() == CUADROS {
        return Ok(());
    }
    *fps = Json::Numero(CUADROS.to_owned());
    let mut texto = String::new();
    json.escribir(&mut texto);
    fs::write(&ruta, texto).map_err(|e| format!("no pude ajustar el motor: {e}"))
}

const SIN_BANDEJA: &str =
    "\n[Software\\\\Wine\\\\Explorer] 1\n\"ShowSystray\"=dword:00000000\n";

/// La primera vez crea el prefijo y le quita a Wine su bandeja, que en GNOME
/// saldría como una ventanita suelta. Se escribe en el archivo, con el motor
/// apagado: al cerrar la caja Wine no alcanza a guardar su registro.
fn estrenar(r: &Rutas, ps: &mut Programas) -> Result<(), String> {
    let registro = r.prefijo().join("pfx/user.reg");
    if !registro.is_file() {
        let mut c = caja_proton(r, None);
        c.arg("--").ruta(&r.proton.join("proton"));
        c.args(&["run", "c:\\windows\\system32\\hostname.exe"]);
        ps.correr("estreno", c.orden, Duration::from_secs(180));
    }
    let mut texto = fs::read_to_string(&registro)
        .map_err(|e| format!("Proton no creó su prefijo: {e}"))?;
    if !texto.contains("\"ShowSystray\"") {
        texto.push_str(SIN_BANDEJA);
        fs::write(&registro, texto).map_err(|e| format!("no pude ajustar Wine: {e}"))?;
    }
    Ok(())
}

fn escena(
    r: &Rutas,
    id: &str,
    puerta: Option<&Puerta>,
    ps: &mut Programas,
) -> Result<Caja, String> {
    preparar(r)?;
    estrenar(r, ps)?;
    let (ancho, alto) = pantalla();
    let mut c = caja_proton(r, puerta);
    c.arg("--").ruta(&r.proton.join("proton")).arg("run").ruta(&r.motor().join("wallpaper64.exe"));
    c.args(&["-control", "openWallpaper", "-file"]);
    c.arg(&a_windows(&r.taller.join(id).join("project.json")));
    c.args(&["-playInWindow", VENTANA, "-borderless"]);
    c.args(&["-width", &ancho.to_string(), "-height", &alto.to_string()]);
    Ok(c)
}

pub struct Motor {
    puerta: Option<Puerta>,
    /// Por donde se le habla al video.
    entrada: Option<fs::File>,
}

fn tubo() -> Result<(String, fs::File), String> {
    let ruta = ejecucion().join("skene-video.tubo");
    let _ = fs::remove_file(&ruta);
    let camino = ruta.display().to_string();
    if !sistema::tubo(&camino) {
        return Err("no pude abrir el tubo del video".into());
    }
    // De ida y vuelta: abierto solo para escribir, esperaría a que alguien lea.
    let f = fs::OpenOptions::new().read(true).write(true).open(&ruta).map_err(|e| e.to_string())?;
    Ok((camino, f))
}

impl Motor {
    pub fn abrir(
        r: &Rutas,
        fondo: &Fondo,
        audio: bool,
        ps: &mut Programas,
    ) -> Result<Self, String> {
        // Muda o no, una escena necesita la puerta para bailar con tu música.
        let puerta = if audio && (r.suena() || fondo.tipo == Tipo::Escena) {
            Puerta::abrir(r, r.suena(), ps)
        } else {
            None
        };
        let mut motor = Self { puerta, entrada: None };
        let abierto = motor.empezar(r, fondo, ps);
        if let Err(e) = abierto {
            motor.cerrar(ps);
            return Err(e);
        }
        Ok(motor)
    }

    fn empezar(&mut self, r: &Rutas, fondo: &Fondo, ps: &mut Programas) -> Result<(), String> {
        let mut por = String::new();
        let c = match (&fondo.tipo, &fondo.archivo) {
            (Tipo::Escena, _) => escena(r, &fondo.id, self.puerta.as_ref(), ps)?,
            (Tipo::Video, Some(archivo)) => {
                let (camino, f) = tubo()?;
                por = camino;
                self.entrada = Some(f);
                caja_video(r, archivo, self.puerta.as_ref())
            }
            (Tipo::Video, None) => return Err(format!("a «{}» le falta su video", fondo.titulo)),
            (Tipo::Web, _) => {
                return Err(format!(
                    "«{}» es una página web: suelen bajar código de internet y Skene no lo permite",
                    fondo.titulo
                ));
            }
            (Tipo::Otro, _) => return Err(format!("no sé poner «{}»", fondo.titulo)),
        };
        fs::create_dir_all(&r.propia).map_err(|e| format!("no pude crear mi carpeta: {e}"))?;
        let registro = r.propia.join("motor.log").display().to_string();
        ps.lanzar(MOTOR, c.orden, &por, &registro)
    }

    /// `false` si para eso hay que reabrir el fondo.
    pub fn sonar(&self, si: bool, ps: &mut Programas) -> bool {
        match &self.puerta {
            Some(p) => p.sonar(si, ps),
            None => !si,
        }
    }

    pub fn vivo(&self, ps: &mut Programas) -> bool {
        ps.vivo(MOTOR)
    }

    /// Quieto gasta cero CPU y conserva su último cuadro. Al video, el único con
    /// entrada, primero se le pide la pausa: congelado en marcha, luego correría
    /// para alcanzar todo el tiempo perdido.
    pub fn aquietar(&mut self, si: bool, ps: &mut Programas) {
        if !si {
            ps.congelar(MOTOR, false);
        }
        if let Some(entrada) = &mut self.entrada {
            let _ = entrada.write_all(if si { b"0\n" } else { b"1\n" });
            if si {
                sleep(Duration::from_millis(150));
            }
        }
        if si {
            ps.congelar(MOTOR, true);
        }
    }

    pub fn cerrar(self, ps: &mut Programas) {
        ps.cerrar(MOTOR);
        if let Some(p) = self.puerta {
            p.cerrar(ps);
        }
    }
}

fn pantalla() -> (u32, u32) {
    fs::read_dir("/sys/class/drm")
        .into_iter()
        .flatten()
        .flatten()
        .filter(|e| {
            fs::read_to_string(e.path().join("status")).is_ok_and(|s| s.trim() == "connected")
        })
        .find_map(|e| {
            let modos = fs::read_to_string(e.path().join("modes")).ok()?;
            let (a, b) = modos.lines().next()?.split_once('x')?;
            Some((a.parse().ok()?, b.trim_end_matches('i').parse().ok()?))
        })
        .unwrap_or((1920, 1080))
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn la_ruta_de_windows() {
        assert_eq!(a_windows(Path::new("/a/b c/p.json")), "Z:\\a\\b c\\p.json");
    }
}
