//! Abrir, congelar y cerrar programas. Lo hace systemd; aquí se le pide.

use std::{
    env, fs,
    path::Path,
    thread::sleep,
    time::{Duration, Instant},
};

use crate::{
    bus::{Bus, Programa},
    rutas::ejecucion,
    sistema,
};

const PASO: Duration = Duration::from_millis(4);

/// Lo que un programa necesita saber de tu sesión.
const SESION: [&str; 7] = [
    "XDG_RUNTIME_DIR", "XDG_CONFIG_HOME", "XDG_DATA_HOME", "XDG_STATE_HOME", "XDG_CACHE_HOME",
    "HOME", "LANG",
];

#[derive(Default)]
pub struct Programas {
    bus: Option<Bus>,
}

pub fn ruta_de(nombre: &str) -> Option<String> {
    for carpeta in ["/usr/bin", "/bin", "/usr/local/bin"] {
        let r = format!("{carpeta}/{nombre}");
        if Path::new(&r).exists() {
            return Some(r);
        }
    }
    None
}

/// En un GNOME de prueba el systemd es el de verdad: ahí los nombres no pueden
/// chocar con los de tu sesión.
fn unidad(nombre: &str) -> String {
    match env::var("SKENE_SYSTEMD") {
        Ok(_) => format!("skene-{nombre}-{}.service", std::process::id()),
        Err(_) => format!("skene-{nombre}.service"),
    }
}

impl Programas {
    fn bus(&mut self) -> Result<&mut Bus, String> {
        if self.bus.is_none() {
            let b = Bus::abrir(sistema::quien(), env::var("SKENE_SYSTEMD").ok())
                .map_err(|e| format!("no pude hablar con systemd: {e}"))?;
            self.bus = Some(b);
        }
        self.bus.as_mut().ok_or_else(String::new)
    }

    /// Tras un error se estrena conexión: cuesta menos que saber si aún sirve.
    fn revisar<T>(&mut self, r: Result<T, String>) -> Result<T, String> {
        if r.is_err() {
            self.bus = None;
        }
        r
    }

    pub fn lanzar(
        &mut self,
        nombre: &str,
        orden: Vec<String>,
        entrada: &str,
        salida: &str,
    ) -> Result<(), String> {
        let mut entorno = Vec::new();
        for v in SESION {
            if let Ok(valor) = env::var(v) {
                entorno.push(format!("{v}={valor}"));
            }
        }
        let p = Programa {
            nombre: unidad(nombre),
            orden,
            entorno,
            entrada: entrada.to_owned(),
            salida: salida.to_owned(),
            // Si el servicio se cae, systemd cierra lo que abrió.
            con: env::var("SKENE_UNIDAD").unwrap_or_default(),
        };
        let r = self.bus()?.lanzar(&p);
        self.revisar(r)
    }

    pub fn vivo(&mut self, nombre: &str) -> bool {
        self.bus().is_ok_and(|b| b.existe(&unidad(nombre)))
    }

    pub fn congelar(&mut self, nombre: &str, si: bool) {
        let r = self.bus().and_then(|b| b.congelar(&unidad(nombre), si));
        if let Err(e) = self.revisar(r) {
            eprintln!("skene: no pude congelar o seguir: {e}");
        }
    }

    pub fn cerrar(&mut self, nombre: &str) {
        // Falla si ya no estaba, que es lo que se quería.
        let _ = self.bus().and_then(|b| b.cerrar(&unidad(nombre)));
        if !self.esperar(nombre, Duration::from_secs(5)) {
            eprintln!("skene: «{nombre}» no se quiso cerrar");
        }
    }

    /// `false` si seguía vivo al cumplirse el plazo.
    pub fn esperar(&mut self, nombre: &str, plazo: Duration) -> bool {
        let desde = Instant::now();
        while self.vivo(nombre) {
            if desde.elapsed() > plazo {
                return false;
            }
            sleep(PASO);
        }
        true
    }

    /// Lo corre hasta el final y devuelve lo que dijo. Atascado, se cierra.
    pub fn correr(&mut self, nombre: &str, orden: Vec<String>, plazo: Duration) -> String {
        let salida = ejecucion().join(format!("skene-{nombre}.txt"));
        let camino = salida.display().to_string();
        if self.lanzar(nombre, orden, "", &camino).is_err() {
            return String::new();
        }
        if !self.esperar(nombre, plazo) {
            self.cerrar(nombre);
        }
        let texto = fs::read(&salida).unwrap_or_default();
        let _ = fs::remove_file(&salida);
        String::from_utf8_lossy(&texto).into_owned()
    }
}
