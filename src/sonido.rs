//! La puerta de sonido: un servidor de audio aparte, solo para el fondo.
//!
//! Por ella el motor suena y oye lo que sale por tus parlantes (para bailar con
//! la música). Si pide el micrófono recibe los parlantes, y no puede cambiar tu
//! salida ni tocar el volumen de otras apps.

use std::{
    fs,
    os::unix::net::UnixStream,
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
    thread::sleep,
    time::{Duration, Instant},
};

use crate::rutas::{Rutas, ejecucion};

const REGLAS: &str = include_str!("sonido.conf");

pub struct Puerta {
    hijo: Child,
    enchufe: PathBuf,
    suena: bool,
}

fn reglas(enchufe: &Path, suena: bool) -> String {
    REGLAS
        .replace("@ENCHUFE@", &enchufe.display().to_string())
        .replace("@MUDO@", if suena { "" } else { "block-playback-stream" })
}

/// Lo que el fondo tiene sonando, según `pw-dump`. El nombre lo pone la puerta.
fn salidas(json: &[u8]) -> Vec<u64> {
    let Ok(todo) = serde_json::from_slice::<serde_json::Value>(json) else { return Vec::new() };
    let nuestra = |o: &&serde_json::Value| {
        let p = &o["info"]["props"];
        p["media.class"] == "Stream/Output/Audio" && p["application.name"] == "Skene"
    };
    todo.as_array().into_iter().flatten().filter(nuestra).filter_map(|o| o["id"].as_u64()).collect()
}

/// Lo que `PipeWire` tiene ahora. Con límite: atascado, dejaría esperando a todos.
fn pipewire() -> Vec<u8> {
    Command::new("timeout")
        .args(["1", "pw-dump"])
        .stderr(Stdio::null())
        .output()
        .map(|s| s.stdout)
        .unwrap_or_default()
}

/// Que alguien reparta el sonido: sin eso, quien quiere sonar se queda esperando
/// y nunca abre su ventana. Al iniciar sesión puede tardar un poco.
fn hay_quien_reparta() -> bool {
    // Sin `pw-dump` no hay cómo saberlo; queda el reintento mudo.
    if !Command::new("pw-dump").arg("--version").stdout(Stdio::null()).status().is_ok_and(|s| s.success()) {
        return true;
    }
    let limite = Instant::now() + Duration::from_secs(2);
    loop {
        if reparte(&pipewire()) {
            return true;
        }
        if Instant::now() > limite {
            return false;
        }
        sleep(Duration::from_millis(200));
    }
}

fn reparte(json: &[u8]) -> bool {
    serde_json::from_slice::<serde_json::Value>(json).is_ok_and(|todo| {
        todo.as_array().into_iter().flatten().any(|o| {
            o["metadata"].as_array().into_iter().flatten().any(|m| m["key"] == "default.audio.sink")
        })
    })
}

impl Puerta {
    /// Sin ella el fondo se ve igual, solo que mudo: por eso no es un error.
    pub fn abrir(r: &Rutas, suena: bool) -> Option<Self> {
        if !hay_quien_reparta() {
            eprintln!("skene: el audio del sistema no responde; el fondo va mudo");
            return None;
        }
        let enchufe = ejecucion().join("skene-sonido.sock");
        let _ = fs::remove_file(&enchufe);
        let conf = r.propia.join("sonido.conf");
        fs::create_dir_all(&r.propia).ok()?;
        fs::write(&conf, reglas(&enchufe, suena)).ok()?;
        let hijo = Command::new("pipewire")
            .arg("-c")
            .arg(&conf)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .ok()?;
        let puerta = Self { hijo, enchufe, suena };
        for _ in 0..100 {
            if UnixStream::connect(&puerta.enchufe).is_ok() {
                return Some(puerta);
            }
            sleep(Duration::from_millis(10));
        }
        eprintln!("skene: PipeWire no abrió la puerta de sonido; el fondo va mudo");
        None
    }

    /// Calla o devuelve el sonido sin reabrir nada. `false` si no se pudo.
    ///
    /// Con `softMute`, que es solo de ahora: el mudo normal lo recordaría
    /// `WirePlumber` y el próximo fondo saldría callado aunque ya no lo quieras.
    pub fn sonar(&self, si: bool) -> bool {
        if !self.suena {
            return !si; // nació muda: para sonar hay que abrir otra
        }
        let orden = format!("{{ softMute = {} }}", !si);
        salidas(&pipewire()).iter().all(|id| {
            Command::new("pw-cli")
                .args(["s", &id.to_string(), "Props", &orden])
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .status()
                .is_ok_and(|s| s.success())
        })
    }

    pub fn enchufe(&self) -> &Path {
        &self.enchufe
    }
}

impl Drop for Puerta {
    fn drop(&mut self) {
        let _ = self.hijo.kill();
        let _ = self.hijo.wait();
        let _ = fs::remove_file(&self.enchufe);
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn sabe_si_alguien_reparte() {
        assert!(reparte(br#"[{"id":1},{"metadata":[{"key":"default.audio.sink","value":{}}]}]"#));
        assert!(!reparte(br#"[{"metadata":[{"key":"log.level"}]}]"#));
        assert!(!reparte(b""));
    }

    #[test]
    fn solo_calla_lo_suyo() {
        let json = br#"[{"id":7,"info":{"props":{"media.class":"Stream/Output/Audio","application.name":"Skene"}}},
            {"id":8,"info":{"props":{"media.class":"Stream/Output/Audio","application.name":"Spotify"}}},
            {"id":9,"info":{"props":{"media.class":"Stream/Input/Audio","application.name":"Skene"}}},
            {"id":10,"type":"PipeWire:Interface:Core"}]"#;
        assert_eq!(salidas(json), [7]);
        assert!(salidas(b"nada").is_empty());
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
