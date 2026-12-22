//! El ratón del fondo. Xwayland no se entera del cursor cuando está sobre el
//! escritorio, y ahí es donde Wallpaper Engine lo busca. La extensión cuenta
//! dónde va y aquí se mueve el cursor interno de X; el tuyo ni se entera.

use std::io::BufRead;

use x11rb::{connection::Connection, protocol::xproto::ConnectionExt};

fn punto(linea: &str) -> Option<(i16, i16)> {
    let (x, y) = linea.trim().split_once(' ')?;
    Some((x.parse().ok()?, y.parse().ok()?))
}

/// Sigue los puntos («x y» por renglón) hasta que la extensión cuelgue.
pub fn seguir(lineas: impl BufRead) {
    let Ok((x, pantalla)) = x11rb::connect(None) else {
        eprintln!("skene: sin X no hay ratón en las escenas");
        return;
    };
    let raiz = x.setup().roots[pantalla].root;
    for (a, b) in lineas.lines().map_while(Result::ok).filter_map(|l| punto(&l)) {
        if x.warp_pointer(x11rb::NONE, raiz, 0, 0, 0, 0, a, b).is_err() || x.flush().is_err() {
            return;
        }
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn solo_entiende_puntos() {
        assert_eq!(punto("12 -3\n"), Some((12, -3)));
        for malo in ["", "1", "a b", "1 2 3", "99999 1"] {
            assert_eq!(punto(malo), None, "{malo:?}");
        }
    }
}
