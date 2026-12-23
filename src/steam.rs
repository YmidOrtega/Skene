use std::{
    path::Path,
    process::{Command, Stdio},
};

/// `HOME` es la casa de ese Steam: en snap y flatpak no es la tuya, y ahí está su puerta.
fn casa(steam: &Path) -> Option<&Path> {
    let sobra = if steam.ends_with(".local/share/Steam") { 3 } else { 2 };
    steam.ancestors().nth(sobra)
}

pub fn cancelar(steam: &Path, id: &str) -> Result<(), String> {
    let salida = Command::new("python3")
        .args(["-I", "-c", include_str!("steam.py")])
        .arg(steam.join("linux64/steamclient.so"))
        .arg(id)
        .env("HOME", casa(steam).ok_or("no encuentro Steam")?)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .output()
        .map_err(|e| format!("no pude abrir python3: {e}"))?;
    if salida.status.success() {
        return Ok(());
    }
    let dicho = String::from_utf8_lossy(&salida.stderr);
    Err(dicho.lines().last().unwrap_or("Steam se cerró a media pregunta").to_owned())
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn cada_steam_tiene_su_casa() {
        for (steam, debe) in [
            ("/c/yo/.local/share/Steam", "/c/yo"),
            ("/c/yo/.steam/steam", "/c/yo"),
            ("/c/yo/snap/steam/common/.local/share/Steam", "/c/yo/snap/steam/common"),
        ] {
            assert_eq!(casa(Path::new(steam)), Some(Path::new(debe)));
        }
    }

    #[test]
    fn sin_steam_se_explica() {
        let error = cancelar(Path::new("/no/hay/.local/share/Steam"), "1").unwrap_err();
        assert_eq!(error, "no encuentro las piezas de Steam");
    }
}
