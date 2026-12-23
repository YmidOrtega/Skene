//! La puerta de sonido: un servidor de audio aparte, solo para el fondo.
//!
//! Por ella el motor suena y oye lo que sale por tus parlantes (para bailar con
//! la música). Si pide el micrófono recibe los parlantes, y no puede cambiar tu
//! salida ni tocar el volumen de otras apps.

use std::{
    fs,
    os::unix::net::UnixStream,
    path::{Path, PathBuf},
    thread::sleep,
    time::{Duration, Instant},
};

use crate::{
    json::{self, Json},
    programas::{Programas, ruta_de},
    rutas::{Rutas, ejecucion},
};

const REGLAS: &str = include_str!("sonido.conf");

pub struct Puerta {
    enchufe: PathBuf,
    suena: bool,
}

fn reglas(enchufe: &Path, suena: bool) -> String {
    REGLAS
        .replace("@ENCHUFE@", &enchufe.display().to_string())
        .replace("@MUDO@", if suena { "" } else { "block-playback-stream" })
}

/// Lo que el fondo tiene sonando, según `pw-dump`. El nombre lo pone la puerta.
fn salidas(texto: &str) -> Vec<String> {
    let mut suyas = Vec::new();
    let Some(todo) = json::leer(texto) else { return suyas };
    for o in todo.lista() {
        let Some(p) = o.campo("info").and_then(|i| i.campo("props")) else { continue };
        let es = |clave: &str, valor: &str| p.campo(clave).map_or("", Json::texto) == valor;
        if es("media.class", "Stream/Output/Audio") && es("application.name", "Skene") {
            suyas.push(o.campo("id").map_or("", Json::numero).to_owned());
        }
    }
    suyas
}

/// Lo que `PipeWire` tiene ahora. Con límite: atascado, dejaría esperando a todos.
fn pipewire(dump: &str, ps: &mut Programas) -> String {
    ps.correr("oido", vec![dump.to_owned()], Duration::from_secs(1))
}

/// Que alguien reparta el sonido: sin eso, quien quiere sonar se queda esperando
/// y nunca abre su ventana. Al iniciar sesión puede tardar un poco.
fn hay_quien_reparta(ps: &mut Programas) -> bool {
    // Sin `pw-dump` no hay cómo saberlo; queda el reintento mudo.
    let Some(dump) = ruta_de("pw-dump") else { return true };
    let desde = Instant::now();
    loop {
        if reparte(&pipewire(&dump, ps)) {
            return true;
        }
        if desde.elapsed() > Duration::from_secs(2) {
            return false;
        }
        sleep(Duration::from_millis(200));
    }
}

fn reparte(texto: &str) -> bool {
    json::leer(texto).is_some_and(|todo| {
        todo.lista().iter().any(|o| {
            o.campo("metadata").map_or(&[][..], Json::lista).iter().any(|m| {
                m.campo("key").map_or("", Json::texto) == "default.audio.sink"
            })
        })
    })
}

const PUERTA: &str = "sonido";

impl Puerta {
    /// Sin ella el fondo se ve igual, solo que mudo: por eso no es un error.
    pub fn abrir(r: &Rutas, suena: bool, ps: &mut Programas) -> Option<Self> {
        if !hay_quien_reparta(ps) {
            eprintln!("skene: el audio del sistema no responde; el fondo va mudo");
            return None;
        }
        let enchufe = ejecucion().join("skene-sonido.sock");
        let _ = fs::remove_file(&enchufe);
        let conf = r.propia.join("sonido.conf");
        fs::create_dir_all(&r.propia).ok()?;
        fs::write(&conf, reglas(&enchufe, suena)).ok()?;
        let orden = vec![ruta_de("pipewire")?, "-c".to_owned(), conf.display().to_string()];
        ps.lanzar(PUERTA, orden, "", "/dev/null").ok()?;
        let puerta = Self { enchufe, suena };
        for _ in 0..100 {
            if UnixStream::connect(&puerta.enchufe).is_ok() {
                return Some(puerta);
            }
            sleep(Duration::from_millis(10));
        }
        eprintln!("skene: PipeWire no abrió la puerta de sonido; el fondo va mudo");
        puerta.cerrar(ps);
        None
    }

    /// Calla o devuelve el sonido sin reabrir nada. `false` si no se pudo.
    ///
    /// Con `softMute`, que es solo de ahora: el mudo normal lo recordaría
    /// `WirePlumber` y el próximo fondo saldría callado aunque ya no lo quieras.
    pub fn sonar(&self, si: bool, ps: &mut Programas) -> bool {
        if !self.suena {
            return !si; // nació muda: para sonar hay que abrir otra
        }
        let (Some(dump), Some(cli)) = (ruta_de("pw-dump"), ruta_de("pw-cli")) else { return false };
        let ajuste = format!("{{ softMute = {} }}", !si);
        for id in salidas(&pipewire(&dump, ps)) {
            let orden = [cli.as_str(), "s", id.as_str(), "Props", ajuste.as_str()];
            ps.correr("oido", orden.iter().map(|a| (*a).to_owned()).collect(), Duration::from_secs(1));
        }
        true
    }

    pub fn cerrar(self, ps: &mut Programas) {
        ps.cerrar(PUERTA);
        let _ = fs::remove_file(&self.enchufe);
    }

    pub fn enchufe(&self) -> &Path {
        &self.enchufe
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn sabe_si_alguien_reparte() {
        assert!(reparte(r#"[{"id":1},{"metadata":[{"key":"default.audio.sink","value":{}}]}]"#));
        assert!(!reparte(r#"[{"metadata":[{"key":"log.level"}]}]"#));
        assert!(!reparte(""));
    }

    #[test]
    fn solo_calla_lo_suyo() {
        let json = r#"[{"id":7,"info":{"props":{"media.class":"Stream/Output/Audio","application.name":"Skene"}}},
            {"id":8,"info":{"props":{"media.class":"Stream/Output/Audio","application.name":"Spotify"}}},
            {"id":9,"info":{"props":{"media.class":"Stream/Input/Audio","application.name":"Skene"}}},
            {"id":10,"type":"PipeWire:Interface:Core"}]"#;
        assert_eq!(salidas(json), ["7"]);
        assert!(salidas("nada").is_empty());
    }

    #[test]
    fn la_puerta_siempre_es_restringida_y_sin_microfono() {
        for suena in [true, false] {
            let r = reglas(Path::new("/x.sock"), suena);
            assert!(r.contains(r#"address = "unix:/x.sock" client.access = "restricted""#));
            assert!(r.contains("stream.capture.sink = true"));
            assert!(r.contains("pulse.allow-module-loading = false"));
            assert_eq!(r.contains("block-playback-stream"), !suena);
            assert!(!r.contains('@'), "queda algo por rellenar");
        }
    }
}
