//! Dónde está cada cosa: lo de Steam, que solo se lee, y lo propio.

use std::{env, fs, path::PathBuf};

pub const APP: &str = "431960";

pub struct Rutas {
    /// La raíz de Steam (la del snap o la clásica).
    pub steam: PathBuf,
    pub proton: PathBuf,
    /// Wallpaper Engine tal como lo instala Steam.
    pub original: PathBuf,
    pub taller: PathBuf,
    /// Lo de Skene: el prefijo de Wine, el espejo del motor y su casa.
    pub propia: PathBuf,
    pub estado: PathBuf,
}

fn casa() -> PathBuf {
    env::var_os("HOME").map(PathBuf::from).unwrap_or_default()
}

fn xdg(variable: &str, defecto: &str) -> PathBuf {
    env::var_os(variable)
        .filter(|v| !v.is_empty())
        .map_or_else(|| casa().join(defecto), PathBuf::from)
}

pub fn ejecucion() -> PathBuf {
    env::var_os("XDG_RUNTIME_DIR").map_or_else(env::temp_dir, PathBuf::from)
}

pub fn enchufe() -> PathBuf {
    ejecucion().join("skene.sock")
}

impl Rutas {
    pub fn buscar() -> Result<Self, String> {
        let casa = casa();
        let steam = [
            "snap/steam/common/.local/share/Steam",
            ".local/share/Steam",
            ".steam/steam",
        ]
        .iter()
        .map(|r| casa.join(r))
        .find(|r| r.join("steamapps/common/wallpaper_engine/wallpaper64.exe").is_file())
        .ok_or("no encuentro Wallpaper Engine: instálalo en Steam con Proton")?;

        let comunes = steam.join("steamapps/common");
        let proton = proton(&comunes).ok_or("no encuentro Proton Experimental en Steam")?;
        Ok(Self {
            original: comunes.join("wallpaper_engine"),
            taller: steam.join("steamapps/workshop/content").join(APP),
            propia: xdg("XDG_DATA_HOME", ".local/share").join("skene"),
            estado: xdg("XDG_STATE_HOME", ".local/state").join("skene"),
            proton,
            steam,
        })
    }

    pub fn prefijo(&self) -> PathBuf {
        self.propia.join("prefijo")
    }

    pub fn motor(&self) -> PathBuf {
        self.propia.join("motor")
    }

    pub fn guardado(&self) -> Option<String> {
        let id = fs::read_to_string(self.estado.join("fondo")).ok()?;
        Some(id.trim().to_owned()).filter(|s| !s.is_empty())
    }

    /// Suena salvo que hayas dicho que no.
    pub fn suena(&self) -> bool {
        !self.estado.join("mudo").exists()
    }

    pub fn sonar(&self, si: bool) -> Result<(), String> {
        let mudo = self.estado.join("mudo");
        let hecho = if si {
            fs::remove_file(&mudo).or_else(|_| if mudo.exists() { Err("no se deja borrar") } else { Ok(()) })
        } else {
            fs::create_dir_all(&self.estado)
                .and_then(|()| fs::write(&mudo, ""))
                .map_err(|_| "no se deja escribir")
        };
        hecho.map_err(|e| format!("{}: {e}", mudo.display()))
    }

    pub fn guardar(&self, id: &str) -> Result<(), String> {
        fs::create_dir_all(&self.estado)
            .and_then(|()| fs::write(self.estado.join("fondo"), id))
            .map_err(|e| format!("no pude recordar el fondo: {e}"))
    }
}

fn proton(comunes: &std::path::Path) -> Option<PathBuf> {
    // El nombre lleva un guion corto o largo según la versión de Steam.
    let mut hallados: Vec<PathBuf> = fs::read_dir(comunes)
        .ok()?
        .flatten()
        .map(|e| e.path())
        .filter(|r| {
            r.file_name()
                .and_then(|n| n.to_str())
                .is_some_and(|n| n.starts_with("Proton") && n.ends_with("Experimental"))
        })
        .filter(|r| r.join("proton").is_file())
        .collect();
    hallados.sort();
    hallados.pop()
}
