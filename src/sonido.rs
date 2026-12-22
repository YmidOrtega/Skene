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
    time::Duration,
};

use crate::rutas::{Rutas, ejecucion};

const REGLAS: &str = include_str!("sonido.conf");

pub struct Puerta {
    hijo: Child,
    enchufe: PathBuf,
}

fn reglas(enchufe: &Path, suena: bool) -> String {
    REGLAS
        .replace("@ENCHUFE@", &enchufe.display().to_string())
        .replace("@MUDO@", if suena { "" } else { "block-playback-stream" })
}

impl Puerta {
    /// Sin ella el fondo se ve igual, solo que mudo: por eso no es un error.
    pub fn abrir(r: &Rutas, suena: bool) -> Option<Self> {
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
        let puerta = Self { hijo, enchufe };
        for _ in 0..100 {
            if UnixStream::connect(&puerta.enchufe).is_ok() {
                return Some(puerta);
            }
            sleep(Duration::from_millis(10));
        }
        eprintln!("skene: PipeWire no abrió la puerta de sonido; el fondo va mudo");
        None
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
