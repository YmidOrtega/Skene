use std::{
    env, fs,
    path::{Path, PathBuf},
    time::Duration,
};

pub const APP: &str = "431960";

pub struct Rutas {
    pub steam: PathBuf,
    pub proton: PathBuf,
    pub original: PathBuf,
    pub taller: PathBuf,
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
    /// Nunca falla: sin Steam quedan tus imágenes, y `falta` dice qué instalar.
    pub fn buscar() -> Self {
        let casa = casa();
        let steam = [
            ".local/share/Steam",
            ".steam/steam",
            "snap/steam/common/.local/share/Steam",
            ".var/app/com.valvesoftware.Steam/.local/share/Steam",
        ]
        .iter()
        .map(|r| casa.join(r));
        let steam: Vec<PathBuf> = steam.filter(|r| r.join("steamapps").is_dir()).collect();
        // Una biblioteca de Steam puede vivir en otro disco.
        let hallado = steam.iter().find_map(|raiz| {
            let todas = bibliotecas(raiz);
            let con = |r: &str| todas.iter().map(|b| b.join(r)).find(|p| p.exists());
            Some(Self {
                original: con("steamapps/common/wallpaper_engine/wallpaper64.exe")?.parent()?.into(),
                taller: con(&format!("steamapps/workshop/content/{APP}")).unwrap_or_default(),
                proton: todas
                    .iter()
                    .find_map(|b| proton(&b.join("steamapps/common")))
                    .unwrap_or_default(),
                steam: raiz.clone(),
                ..Self::vacias()
            })
        });
        hallado.unwrap_or_else(|| Self {
            steam: steam.first().cloned().unwrap_or_default(),
            ..Self::vacias()
        })
    }

    fn vacias() -> Self {
        Self {
            steam: PathBuf::new(),
            proton: PathBuf::new(),
            original: PathBuf::new(),
            taller: PathBuf::new(),
            propia: xdg("XDG_DATA_HOME", ".local/share").join("skene"),
            estado: xdg("XDG_STATE_HOME", ".local/state").join("skene"),
        }
    }

    pub fn falta(&self) -> Option<&'static str> {
        let no = |r: &Path| r.as_os_str().is_empty();
        if no(&self.steam) {
            Some("no encuentro Steam: instálalo y entra con tu cuenta")
        } else if no(&self.original) {
            Some("no encuentro Wallpaper Engine: instálalo en Steam con Proton \
                  (steam steam://install/431960)")
        } else if no(&self.proton) {
            Some("no encuentro Proton Experimental: steam steam://install/1493710")
        } else {
            None
        }
    }

    pub fn prefijo(&self) -> PathBuf {
        self.propia.join("prefijo")
    }

    pub fn motor(&self) -> PathBuf {
        self.propia.join("motor")
    }

    /// Cada ajuste es un archivo con su nombre; vacío o ausente es el normal.
    pub fn leer(&self, ajuste: &str) -> Option<String> {
        let texto = fs::read_to_string(self.estado.join(ajuste)).ok()?;
        Some(texto.trim().to_owned()).filter(|s| !s.is_empty())
    }

    pub fn escribir(&self, ajuste: &str, valor: &str) -> Result<(), String> {
        fs::create_dir_all(&self.estado)
            .and_then(|()| fs::write(self.estado.join(ajuste), valor))
            .map_err(|e| format!("no pude guardar «{ajuste}»: {e}"))
    }

    pub fn guardado(&self) -> Option<String> {
        self.leer("fondo")
    }

    pub fn guardar(&self, id: &str) -> Result<(), String> {
        self.escribir("fondo", id)
    }

    /// Así «cada día» se cumple aunque apagues el equipo todas las noches.
    pub fn puesto_hace(&self) -> Duration {
        fs::metadata(self.estado.join("fondo"))
            .and_then(|m| m.modified())
            .ok()
            .and_then(|t| t.elapsed().ok())
            .unwrap_or_default()
    }

    // Antes de los ajustes, estar mudo era que el archivo existiera, aun vacío.
    pub fn suena(&self) -> bool {
        !self.estado.join("mudo").exists()
    }

    pub fn sonar(&self, si: bool) -> Result<(), String> {
        if !si {
            return self.escribir("mudo", "");
        }
        match fs::remove_file(self.estado.join("mudo")) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => {
                Err(format!("no pude quitar el silencio: {e}"))
            }
            _ => Ok(()),
        }
    }

    /// La carpeta de tus imágenes: la que dijiste o la primera que exista.
    pub fn imagenes(&self) -> PathBuf {
        if let Some(r) = self.leer("imagenes") {
            return r.into();
        }
        let fotos = fotos();
        let candidatas = [
            fotos.join("Wallpapers"),
            fotos.join("Fondos"),
            xdg("XDG_DATA_HOME", ".local/share").join("backgrounds"),
        ];
        candidatas.iter().find(|r| r.is_dir()).unwrap_or(&candidatas[0]).clone()
    }
}

fn fotos() -> PathBuf {
    let texto = fs::read_to_string(xdg("XDG_CONFIG_HOME", ".config").join("user-dirs.dirs"));
    texto
        .ok()
        .and_then(|t| {
            let r = t.lines().find_map(|l| l.strip_prefix("XDG_PICTURES_DIR="))?.trim_matches('"');
            Some(r.strip_prefix("$HOME/").map_or_else(|| r.into(), |r| casa().join(r)))
        })
        .unwrap_or_else(|| casa().join("Pictures"))
}

fn bibliotecas(raiz: &Path) -> Vec<PathBuf> {
    let texto = fs::read_to_string(raiz.join("steamapps/libraryfolders.vdf")).unwrap_or_default();
    let mut todas = vec![raiz.to_owned()];
    todas.extend(rutas_de(&texto));
    todas
}

/// De cada renglón `"path"  "/disco/SteamLibrary"`, la ruta.
fn rutas_de(vdf: &str) -> Vec<PathBuf> {
    vdf.lines()
        .filter_map(|l| {
            let mut partes = l.split('"').skip(1).step_by(2);
            (partes.next()? == "path").then(|| partes.next().map(PathBuf::from))?
        })
        .collect()
}

fn proton(comunes: &Path) -> Option<PathBuf> {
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

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn las_bibliotecas_de_otros_discos() {
        let vdf = "\"libraryfolders\"\n{\n\t\"0\"\n\t{\n\t\t\"path\"\t\t\"/home/a/Steam\"\n\t\t\"label\"\t\t\"path\"\n\t}\n\t\"1\"\n\t{\n\t\t\"path\"\t\t\"/mnt/disco 2/Juegos\"\n\t}\n}";
        assert_eq!(rutas_de(vdf), [Path::new("/home/a/Steam"), Path::new("/mnt/disco 2/Juegos")]);
        assert!(rutas_de("").is_empty());
    }
}
