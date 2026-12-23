use std::{
    fs,
    path::{Path, PathBuf},
};

use crate::ajustes;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Tipo {
    Escena,
    Video,
    Web,
    Otro,
}

impl Tipo {
    fn de(texto: &str) -> Self {
        match texto.to_ascii_lowercase().as_str() {
            "scene" => Self::Escena,
            "video" => Self::Video,
            "web" => Self::Web,
            _ => Self::Otro,
        }
    }

    pub fn nombre(&self) -> &'static str {
        match self {
            Self::Escena => "escena",
            Self::Video => "video",
            Self::Web => "web",
            Self::Otro => "otro",
        }
    }
}

#[derive(Debug, Clone)]
pub struct Fondo {
    pub id: String,
    pub titulo: String,
    pub tipo: Tipo,
    pub vista: Option<PathBuf>,
    pub archivo: Option<PathBuf>,
    pub ajustes: usize,
}

/// Los títulos los escriben desconocidos: sin saltos ni caracteres de control.
fn limpio(titulo: &str) -> String {
    let t: String = titulo.chars().map(|c| if c.is_control() { ' ' } else { c }).collect();
    t.trim().to_owned()
}

pub fn leer(taller: &Path) -> Vec<Fondo> {
    let mut fondos: Vec<Fondo> = fs::read_dir(taller)
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|e| uno(&e.path()))
        .collect();
    fondos.sort_by_key(|f| f.titulo.to_lowercase());
    fondos
}

pub fn uno(carpeta: &Path) -> Option<Fondo> {
    let id = carpeta.file_name()?.to_str()?.to_owned();
    if !id.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    let json = ajustes::proyecto(carpeta)?;
    let campo = |c: &str| json.get(c).and_then(|v| v.as_str()).unwrap_or_default();
    let tipo = Tipo::de(campo("type"));
    Some(Fondo {
        titulo: limpio(campo("title")),
        ajustes: if tipo == Tipo::Escena {
            ajustes::cuantos(&json)
        } else {
            0
        },
        tipo,
        vista: dentro(carpeta, campo("preview")),
        archivo: dentro(carpeta, campo("file")),
        id,
    })
}

/// El nombre lo escribe el autor del fondo: solo vale un archivo de su carpeta.
fn dentro(carpeta: &Path, nombre: &str) -> Option<PathBuf> {
    if nombre.contains(char::is_control) {
        return None;
    }
    let ruta = carpeta.join(nombre);
    let real = ruta.canonicalize().ok()?;
    (real.is_file() && real.starts_with(carpeta.canonicalize().ok()?)).then_some(ruta)
}

impl Fondo {
    pub fn se_puede(&self) -> bool {
        matches!(self.tipo, Tipo::Escena | Tipo::Video)
    }
}

pub fn catalogo(fondos: &[Fondo]) -> String {
    fondos
        .iter()
        .filter(|f| f.se_puede())
        .filter_map(|f| {
            Some(format!("\n{}\t{}\t{}\t{}", f.id, f.vista.as_ref()?.to_str()?, f.titulo, f.ajustes))
        })
        .collect()
}

pub fn imagenes(carpeta: &Path) -> String {
    let mut rutas: Vec<String> = fs::read_dir(carpeta)
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|e| e.path().to_str().map(str::to_owned))
        .filter(|r| !r.contains(char::is_control))
        .filter(|r| {
            r.rsplit_once('.').is_some_and(|(_, ext)| {
                ["jpg", "jpeg", "png", "webp", "avif", "jxl"]
                    .contains(&ext.to_ascii_lowercase().as_str())
            })
        })
        .collect();
    rutas.sort_by_key(|r| r.to_lowercase());
    rutas
        .iter()
        .map(|r| {
            let nombre = r.rsplit('/').next().unwrap_or(r);
            format!("\n\t{r}\t{}", nombre.rsplit_once('.').map_or(nombre, |(n, _)| n))
        })
        .collect()
}

pub fn buscar<'a>(fondos: &'a [Fondo], consulta: &str) -> Vec<&'a Fondo> {
    if let Some(f) = fondos.iter().find(|f| f.id == consulta) {
        return vec![f];
    }
    let consulta = consulta.to_lowercase();
    fondos
        .iter()
        .filter(|f| {
            let t = f.titulo.to_lowercase();
            consulta.split_whitespace().all(|p| t.contains(p))
        })
        .collect()
}

#[cfg(test)]
mod pruebas {
    use super::*;

    fn f(id: &str, titulo: &str) -> Fondo {
        Fondo {
            id: id.into(), titulo: titulo.into(), tipo: Tipo::Escena, vista: None, archivo: None,
            ajustes: 0,
        }
    }

    #[test]
    fn busca_por_palabras_sin_orden_ni_mayusculas() {
        let v = [f("1", "Overlord - Albedo [4K]"), f("2", "Albedo"), f("3", "Frieren N°3 4K")];
        assert_eq!(buscar(&v, "albedo OVERLORD").len(), 1);
        assert_eq!(buscar(&v, "albedo").len(), 2);
        assert_eq!(buscar(&v, "3")[0].titulo, "Frieren N°3 4K", "el id exacto manda");
        assert!(buscar(&v, "nada").is_empty());
    }

    #[test]
    fn el_titulo_no_puede_colar_lineas() {
        assert_eq!(limpio(" a\nb\u{1b}[31m "), "a b [31m");
    }

    #[test]
    fn un_archivo_no_sale_de_su_carpeta() {
        let src = Path::new(env!("CARGO_MANIFEST_DIR")).join("src");
        assert!(dentro(&src, "main.rs").is_some());
        for mala in ["../Cargo.toml", "/etc/passwd", "", "..", "no-existe.jpg", "main.rs\n"] {
            assert_eq!(dentro(&src, mala), None, "{mala:?}");
        }
    }

    #[test]
    fn el_catalogo_trae_lo_que_se_puede_poner() {
        let con = |id: &str, tipo| Fondo { vista: Some("/x/a.jpg".into()), tipo, ..f(id, "T") };
        let v = [con("1", Tipo::Escena), con("2", Tipo::Video), con("4", Tipo::Web), f("3", "sin")];
        assert_eq!(catalogo(&v), "\n1\t/x/a.jpg\tT\t0\n2\t/x/a.jpg\tT\t0");
    }

    #[test]
    fn solo_las_imagenes_de_la_carpeta() {
        let docs = Path::new(env!("CARGO_MANIFEST_DIR")).join("pruebas");
        assert_eq!(imagenes(&docs), "", "los guiones no son fondos");
        assert_eq!(imagenes(Path::new("/no/existe")), "");
    }

    #[test]
    fn el_tipo_no_distingue_mayusculas() {
        assert_eq!(Tipo::de("Scene"), Tipo::Escena);
        assert_eq!(Tipo::de("application"), Tipo::Otro);
    }
}
