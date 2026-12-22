//! Los dos motores, encerrados: Wallpaper Engine bajo Proton para las escenas y
//! GStreamer para los videos. Sin internet y sin ver tu carpeta personal: los
//! fondos los hacen desconocidos; esta es la pared.

use std::{
    env, fs,
    io::Write,
    os::unix::fs::symlink,
    path::Path,
    process::{Child, Command, Stdio},
    thread::sleep,
    time::Duration,
};

use rustix::process::{Pid, Signal, kill_process};

use crate::{
    biblioteca::{Fondo, Tipo},
    rutas::{APP, Rutas},
    sonido::Puerta,
};

pub const VENTANA: &str = "skene-fondo";

/// Las paredes de la caja: sin red, sin ver otros procesos ni su memoria, y se
/// cae con Skene. Son el serial del sello del README.
const PAREDES: &str =
    "--unshare-net --unshare-pid --unshare-ipc --die-with-parent --new-session";

const MARCA: &str = "SKENE_CAJA";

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

fn ver(c: &mut Command, ruta: impl AsRef<Path>) {
    c.arg("--ro-bind-try").arg(ruta.as_ref()).arg(ruta.as_ref());
}

fn caja(r: &Rutas, entorno: &[&str]) -> Command {
    let mut c = Command::new("bwrap");
    c.args(PAREDES.split(' '));
    c.args(["--ro-bind", "/", "/", "--dev", "/dev", "--proc", "/proc"]);
    // De los dispositivos, solo la tarjeta gráfica: ni cámara ni teclado.
    c.args(["--dev-bind-try", "/dev/dri", "/dev/dri"]);
    for e in fs::read_dir("/dev").into_iter().flatten().flatten() {
        if e.file_name().to_string_lossy().starts_with("nvidia") {
            c.arg("--dev-bind-try").arg(e.path()).arg(e.path());
        }
    }
    for vacia in ["/tmp", "/home", "/root", "/mnt", "/media", "/run/user", "/var/tmp"] {
        if Path::new(vacia).exists() {
            c.args(["--tmpfs", vacia]);
        }
    }
    c.env_clear().env("PATH", "/usr/bin:/bin").env(MARCA, &r.propia);
    for v in ["LANG", "XDG_RUNTIME_DIR"].iter().chain(entorno) {
        if let Some(valor) = env::var_os(v) {
            c.env(v, valor);
        }
    }
    c
}

fn caja_proton(r: &Rutas, puerta: Option<&Puerta>) -> Command {
    let mut c = caja(r, &["DISPLAY", "XAUTHORITY"]);
    // De Steam, solo las piezas: nunca `config`, donde vive tu sesión.
    for pieza in ["linux64", "linux32", "legacycompat"] {
        ver(&mut c, r.steam.join(pieza));
    }
    for ruta in [&r.proton, &r.original, &r.taller] {
        ver(&mut c, ruta);
    }
    // Proton toma este candado aunque no vaya a escribir nada.
    let candado = r.proton.join("dist.lock");
    c.arg("--bind-try").arg(&candado).arg(&candado);
    c.arg("--bind").arg(&r.propia).arg(&r.propia);
    ver(&mut c, "/tmp/.X11-unix");
    if let Some(x) = env::var_os("XAUTHORITY") {
        ver(&mut c, x);
    }
    oir(&mut c, puerta);
    c.env("HOME", r.propia.join("casa"))
        .env("STEAM_COMPAT_DATA_PATH", r.prefijo())
        .env("STEAM_COMPAT_CLIENT_INSTALL_PATH", &r.steam)
        .env("SteamAppId", APP)
        .env("SteamGameId", APP)
        .env("PROTON_USE_XALIA", "0")
        .env("DXVK_STATE_CACHE_PATH", &r.propia)
        // Wine busca controles de juego mil veces por segundo. Un fondo no los usa.
        .env("WINEDLLOVERRIDES", "winebus.sys,winehid.sys,wineusb.sys,winebth.sys=")
        .env("WINEDEBUG", "-all,err+all")
        .arg("--chdir")
        .arg(r.motor());
    c
}

fn oir(c: &mut Command, puerta: Option<&Puerta>) {
    if let Some(p) = puerta {
        ver(c, p.enchufe());
        c.env("PULSE_SERVER", format!("unix:{}", p.enchufe().display()));
    }
}

/// El video solo ve su archivo y Wayland, que no deja mirar otras ventanas.
fn caja_video(r: &Rutas, archivo: &Path, puerta: Option<&Puerta>) -> Command {
    let mut c = caja(r, &["WAYLAND_DISPLAY"]);
    ver(&mut c, archivo);
    if let (Some(dir), Some(w)) = (env::var_os("XDG_RUNTIME_DIR"), env::var_os("WAYLAND_DISPLAY")) {
        ver(&mut c, Path::new(&dir).join(w));
    }
    // El catálogo de GStreamer, solo para leer: revisarlo cuesta dos segundos.
    if let Some(casa) = env::var_os("HOME") {
        let catalogo = Path::new(&casa).join(".cache/gstreamer-1.0/registry.x86_64.bin");
        if catalogo.is_file() {
            ver(&mut c, &catalogo);
            c.env("GST_REGISTRY", catalogo).env("GST_REGISTRY_UPDATE", "no");
        }
    }
    oir(&mut c, puerta);
    // OpenGL de escritorio: el de móviles no comparte memoria con el decodificador.
    c.env("GST_GL_API", "opengl3").env("GST_GL_PLATFORM", "egl");
    // Sin una lengua UTF-8, gjs no sabe leer ni su propio guion.
    c.env("LC_ALL", "C.UTF-8");
    c.env("HOME", "/tmp").args(["--chdir", "/tmp", "--", "gjs", "-c", include_str!("video.js")]);
    let (ancho, alto) = pantalla();
    c.arg(archivo).arg(VENTANA).args([ancho.to_string(), alto.to_string()]);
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

const CUADROS: u32 = 30;

/// El motor viene a 15 cuadros por segundo: poco para seguir al ratón. Se cambia
/// en los ajustes de Skene; los de tu Wallpaper Engine quedan como estén.
fn ritmo(r: &Rutas) -> Result<(), String> {
    let ruta = r.motor().join("config.json");
    // La primera vez no existe: lo crea el motor, y se ajusta a la siguiente.
    let Ok(texto) = fs::read_to_string(&ruta) else { return Ok(()) };
    let Ok(mut json) = serde_json::from_str::<serde_json::Value>(&texto) else { return Ok(()) };
    let Some(fps) = json.pointer_mut("/steamuser/general/user/fps") else { return Ok(()) };
    if *fps == CUADROS {
        return Ok(());
    }
    *fps = CUADROS.into();
    fs::write(&ruta, json.to_string()).map_err(|e| format!("no pude ajustar el motor: {e}"))
}

const SIN_BANDEJA: &str =
    "\n[Software\\\\Wine\\\\Explorer] 1\n\"ShowSystray\"=dword:00000000\n";

/// La primera vez crea el prefijo y le quita a Wine su bandeja, que en GNOME
/// saldría como una ventanita suelta. Se escribe en el archivo, con el motor
/// apagado: al cerrar la caja Wine no alcanza a guardar su registro.
fn estrenar(r: &Rutas) -> Result<(), String> {
    let registro = r.prefijo().join("pfx/user.reg");
    if !registro.is_file() {
        let mut c = caja_proton(r, None);
        c.arg("--").arg(r.proton.join("proton")).args(["run", "c:\\windows\\system32\\hostname.exe"]);
        c.stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
        c.status().map_err(|e| format!("no pude abrir la caja (bwrap): {e}"))?;
    }
    let mut texto = fs::read_to_string(&registro)
        .map_err(|e| format!("Proton no creó su prefijo: {e}"))?;
    if !texto.contains("\"ShowSystray\"") {
        texto.push_str(SIN_BANDEJA);
        fs::write(&registro, texto).map_err(|e| format!("no pude ajustar Wine: {e}"))?;
    }
    Ok(())
}

fn escena(r: &Rutas, id: &str, puerta: Option<&Puerta>) -> Result<Command, String> {
    preparar(r)?;
    estrenar(r)?;
    let (ancho, alto) = pantalla();
    let mut c = caja_proton(r, puerta);
    c.arg("--").arg(r.proton.join("proton")).arg("run").arg(r.motor().join("wallpaper64.exe"));
    c.args(["-control", "openWallpaper", "-file"]);
    c.arg(a_windows(&r.taller.join(id).join("project.json")));
    c.args(["-playInWindow", VENTANA, "-borderless"]);
    c.args(["-width", &ancho.to_string(), "-height", &alto.to_string()]);
    c.stdin(Stdio::null());
    Ok(c)
}

pub struct Motor {
    hijo: Child,
    puerta: Option<Puerta>,
}

impl Motor {
    pub fn abrir(r: &Rutas, fondo: &Fondo, audio: bool) -> Result<Self, String> {
        // Muda o no, una escena necesita la puerta para bailar con tu música.
        let puerta = (audio && (r.suena() || fondo.tipo == Tipo::Escena))
            .then(|| Puerta::abrir(r, r.suena()))
            .flatten();
        let mut c = match (&fondo.tipo, &fondo.archivo) {
            (Tipo::Escena, _) => escena(r, &fondo.id, puerta.as_ref())?,
            (Tipo::Video, Some(archivo)) => {
                let mut c = caja_video(r, archivo, puerta.as_ref());
                c.stdin(Stdio::piped());
                c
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
        let registro = fs::File::create(r.propia.join("motor.log"))
            .map_err(|e| format!("no pude abrir el registro: {e}"))?;
        let copia = registro.try_clone().map_err(|e| e.to_string())?;
        c.stdout(registro).stderr(copia);
        let hijo = c.spawn().map_err(|e| format!("no pude abrir la caja (bwrap): {e}"))?;
        Ok(Self { hijo, puerta })
    }

    /// `false` si para eso hay que reabrir el fondo.
    pub fn sonar(&self, si: bool) -> bool {
        self.puerta.as_ref().map_or(!si, |p| p.sonar(si))
    }

    pub fn vivo(&mut self) -> bool {
        matches!(self.hijo.try_wait(), Ok(None))
    }

    /// Quieto gasta cero CPU y conserva su último cuadro. Al video, el único con
    /// entrada, primero se le pide la pausa: congelado en marcha, luego correría
    /// para alcanzar todo el tiempo perdido.
    pub fn aquietar(&mut self, r: &Rutas, si: bool) {
        let congelar = |senal| {
            for p in procesos(r) {
                let _ = kill_process(p, senal);
            }
        };
        if !si {
            congelar(Signal::CONT);
        }
        if let Some(entrada) = &mut self.hijo.stdin {
            let _ = writeln!(entrada, "{}", u8::from(!si));
            if si {
                sleep(Duration::from_millis(150));
            }
        }
        if si {
            congelar(Signal::STOP);
        }
    }

    /// La caja muere con quien la abrió, pero solo desde que alcanza a pedirlo:
    /// si se cierra recién nacida, el motor sobrevive y su ventana aparece luego,
    /// encima de todo. Por eso se busca lo que haya quedado.
    pub fn cerrar(mut self, r: &Rutas) {
        let _ = self.hijo.kill();
        let _ = self.hijo.wait();
        for _ in 0..50 {
            let quedan = procesos(r);
            if quedan.is_empty() {
                return;
            }
            for p in quedan {
                let _ = kill_process(p, Signal::KILL);
            }
            sleep(Duration::from_millis(10));
        }
    }
}

fn procesos(r: &Rutas) -> Vec<Pid> {
    let marca = format!("{MARCA}={}", r.propia.display());
    fs::read_dir("/proc")
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|e| {
            let pid: i32 = e.file_name().to_str()?.parse().ok()?;
            let entorno = fs::read(e.path().join("environ")).ok()?;
            let es = entorno.split(|b| *b == 0).any(|v| v == marca.as_bytes());
            es.then(|| Pid::from_raw(pid)).flatten()
        })
        .collect()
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
    fn las_paredes_son_las_del_sello() {
        let sello: serde_json::Value =
            serde_json::from_str(include_str!("../docs/img/seal.json")).unwrap();
        let trazos: Vec<f64> = sello["ring"]["ticks"]
            .as_array()
            .unwrap()
            .iter()
            .map(|t| t[0].as_f64().unwrap())
            .collect();
        let bytes: Vec<f64> =
            PAREDES.bytes().map(|b| f64::from(b.count_ones()) / 8.0).collect();
        assert_eq!(trazos, bytes);
    }

    #[test]
    fn la_ruta_de_windows() {
        assert_eq!(a_windows(Path::new("/a/b c/p.json")), "Z:\\a\\b c\\p.json");
    }
}
