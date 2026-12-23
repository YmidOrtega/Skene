//! El ratón del fondo. Xwayland no se entera del cursor cuando está sobre el
//! escritorio, y ahí es donde Wallpaper Engine lo busca. La extensión cuenta
//! dónde va y aquí se mueve el cursor interno de X; el tuyo ni se entera.
//!
//! De X11 solo hacen falta dos mensajes: presentarse y mover.

use std::{
    env, fs,
    io::{BufRead, Read, Write},
    os::unix::net::UnixStream,
};

fn punto(linea: &str) -> Option<(i16, i16)> {
    let (x, y) = linea.trim().split_once(' ')?;
    Some((x.parse().ok()?, y.parse().ok()?))
}

fn sube(n: usize) -> usize {
    n.div_ceil(4) * 4
}

const GALLETA: &[u8] = b"MIT-MAGIC-COOKIE-1";

fn trozo<'a>(b: &'a [u8], i: &mut usize) -> Option<&'a [u8]> {
    let n = b.get(*i..*i + 2)?;
    let desde = *i + 2;
    let hasta = desde + usize::from(n[0]) * 256 + usize::from(n[1]);
    *i = hasta;
    b.get(desde..hasta)
}

/// Del archivo de llaves, la de esta pantalla: `familia, equipo, pantalla, tipo, llave`.
fn llave(b: &[u8], pantalla: &str) -> Vec<u8> {
    let mut i = 0;
    while i + 2 < b.len() {
        i += 2;
        let Some(_) = trozo(b, &mut i) else { break };
        let Some(cual) = trozo(b, &mut i) else { break };
        let Some(tipo) = trozo(b, &mut i) else { break };
        let Some(dato) = trozo(b, &mut i) else { break };
        if tipo == GALLETA && (cual.is_empty() || cual == pantalla.as_bytes()) {
            return dato.to_vec();
        }
    }
    Vec::new()
}

fn saludo(llave: &[u8]) -> Vec<u8> {
    let tipo: &[u8] = if llave.is_empty() { b"" } else { GALLETA };
    let mut m = vec![b'l', 0, 11, 0, 0, 0, tipo.len() as u8, 0, llave.len() as u8, 0, 0, 0];
    for parte in [tipo, llave] {
        m.extend_from_slice(parte);
        while m.len() % 4 != 0 {
            m.push(0);
        }
    }
    m
}

/// La ventana raíz de la primera pantalla, según lo que X cuenta al saludar.
fn raiz(b: &[u8]) -> Option<[u8; 4]> {
    let marca = b.get(16..22)?;
    let fabricante = usize::from(marca[0]) + usize::from(marca[1]) * 256;
    let i = 32 + sube(fabricante) + usize::from(marca[5]) * 8;
    let r = b.get(i..i + 4)?;
    Some([r[0], r[1], r[2], r[3]])
}

fn mover(raiz: [u8; 4], x: i16, y: i16) -> [u8; 24] {
    let mut m = [0u8; 24];
    m[0] = 41;
    m[2] = 6;
    m[8..12].copy_from_slice(&raiz);
    m[20..22].copy_from_slice(&x.to_le_bytes());
    m[22..24].copy_from_slice(&y.to_le_bytes());
    m
}

fn conectar() -> Option<(UnixStream, [u8; 4])> {
    let dicho = env::var("DISPLAY").ok()?;
    let pantalla = dicho.strip_prefix(':')?.split('.').next()?.to_owned();
    let llaves = env::var("XAUTHORITY").ok().and_then(|r| fs::read(r).ok()).unwrap_or_default();
    let mut x = UnixStream::connect(format!("/tmp/.X11-unix/X{pantalla}")).ok()?;
    x.write_all(&saludo(&llave(&llaves, &pantalla))).ok()?;
    let mut c = [0u8; 8];
    x.read_exact(&mut c).ok()?;
    let mut resto = vec![0u8; (usize::from(c[6]) + usize::from(c[7]) * 256) * 4];
    x.read_exact(&mut resto).ok()?;
    if c[0] != 1 {
        return None;
    }
    Some((x, raiz(&resto)?))
}

pub fn seguir(mut lineas: impl BufRead) {
    let Some((mut x, raiz)) = conectar() else {
        eprintln!("skene: sin X no hay ratón en las escenas");
        return;
    };
    let mut linea = String::new();
    loop {
        linea.clear();
        match lineas.read_line(&mut linea) {
            Ok(n) if n > 0 => {}
            _ => return,
        }
        if let Some((a, b)) = punto(&linea)
            && x.write_all(&mover(raiz, a, b)).is_err()
        {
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

    #[test]
    fn la_llave_de_su_pantalla() {
        let una = |cual: &[u8], dato: u8| {
            [&[1, 0, 0, 1, b'h', 0, cual.len() as u8][..], cual, &[0, 18], GALLETA, &[0, 1, dato]].concat()
        };
        let b = [una(b"1", 7), una(b"0", 9)].concat();
        assert_eq!(llave(&b, "0"), [9]);
        assert_eq!(llave(&b, "5"), []);
        assert_eq!(llave(&b[..20], "0"), []);
    }
}
