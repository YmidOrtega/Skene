//! El cambio solo. Cuando se cumple el plazo espera a que algo tape el
//! escritorio y cambia ahí, a tus espaldas; si nada lo tapa, cambia igual tras
//! una gracia. Nunca con algo a pantalla completa (abrir el motor cuesta), ni
//! si aún no viste el que está puesto.

use std::{fs::File, io::Read, time::Duration};

use crate::biblioteca::{self, Fondo};

/// En las pruebas un minuto dura un segundo.
const MINUTO: u64 = if cfg!(feature = "prisa") { 1 } else { 60 };

pub const GRACIA: Duration = Duration::from_secs(5 * MINUTO);

/// Lo que la extensión ve del escritorio.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Vista {
    Tapado,
    Lleno,
    /// Se ve, pero sin moverse: ahorro de energía o animaciones apagadas.
    Quieto,
    Libre,
}

impl Vista {
    pub fn de(texto: &str) -> Self {
        match texto {
            "0" => Self::Tapado,
            "lleno" => Self::Lleno,
            "quieto" => Self::Quieto,
            _ => Self::Libre,
        }
    }

    pub fn se_ve(self) -> bool {
        matches!(self, Self::Quieto | Self::Libre)
    }
}

pub struct Rota {
    pub cada: Duration,
    pub palabras: String,
}

impl Rota {
    /// `30m`, `2h` o `1d`, y si quieres, palabras para rotar solo entre esos.
    pub fn de(texto: &str) -> Option<Self> {
        let (plazo, palabras) = texto.trim().split_once(' ').unwrap_or((texto.trim(), ""));
        let corte = plazo.find(|c: char| !c.is_ascii_digit())?;
        let n: u64 = plazo[..corte].parse().ok()?;
        let minutos = match &plazo[corte..] {
            "m" | "min" => n,
            "h" => n.checked_mul(60)?,
            "d" => n.checked_mul(60 * 24)?,
            _ => return None,
        };
        (1..=60 * 24 * 30).contains(&minutos).then(|| Self {
            cada: Duration::from_secs(minutos * MINUTO),
            palabras: palabras.trim().to_owned(),
        })
    }
}

/// Reparte sin repetir hasta que salgan todos, como una baraja.
#[derive(Default)]
pub struct Baraja {
    salidos: Vec<String>,
}

impl Baraja {
    pub fn sacar<'a>(
        &mut self,
        fondos: &'a [Fondo],
        palabras: &str,
        puesto: Option<&str>,
        azar: u64,
    ) -> Option<&'a Fondo> {
        let otros: Vec<&Fondo> = biblioteca::buscar(fondos, palabras)
            .into_iter()
            .filter(|f| f.se_puede() && Some(f.id.as_str()) != puesto)
            .collect();
        let mut quedan: Vec<&Fondo> =
            otros.iter().copied().filter(|f| !self.salidos.contains(&f.id)).collect();
        if quedan.is_empty() {
            self.salidos.clear();
            quedan = otros;
        }
        let i = usize::try_from(azar % u64::try_from(quedan.len()).ok()?.max(1)).ok()?;
        let elegido = *quedan.get(i)?;
        self.salidos.push(elegido.id.clone());
        Some(elegido)
    }
}

pub fn azar() -> u64 {
    let mut b = [0; 8];
    let _ = File::open("/dev/urandom").and_then(|mut f| f.read_exact(&mut b));
    u64::from_ne_bytes(b)
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use crate::biblioteca::Tipo;

    #[test]
    fn el_plazo_se_escribe_como_se_dice() {
        let r = Rota::de("30m pjsk 4k").unwrap();
        assert_eq!((r.cada.as_secs(), r.palabras.as_str()), (1800, "pjsk 4k"));
        assert_eq!(Rota::de(" 2h ").unwrap().cada.as_secs(), 7200);
        assert_eq!(Rota::de("1d").unwrap().cada.as_secs(), 86400);
        for malo in ["", "30", "0m", "m", "90s", "99999999999999999999h", "400d", "-1h", "ñ"] {
            assert!(Rota::de(malo).is_none(), "{malo:?}");
        }
    }

    #[test]
    fn la_baraja_no_repite_ni_saca_lo_que_no_se_puede_poner() {
        let f = |id: &str, tipo| Fondo {
            id: id.into(), titulo: format!("T{id}"), tipo, vista: None, archivo: None,
        };
        let v = [f("1", Tipo::Escena), f("2", Tipo::Video), f("3", Tipo::Escena), f("4", Tipo::Web)];
        let mut b = Baraja::default();
        let mut puesto = "1".to_owned();
        for vuelta in 0..20 {
            let otro = b.sacar(&v, "", Some(&puesto), vuelta * 7).unwrap().id.clone();
            assert!(otro != puesto && otro != "4");
            puesto = otro;
        }
        let mut b = Baraja::default();
        let mut salieron: Vec<_> = (0..3).map(|i| b.sacar(&v, "", None, i).unwrap().id.clone()).collect();
        salieron.sort();
        assert_eq!(salieron, ["1", "2", "3"], "una vuelta completa los saca a todos");
        assert!(b.sacar(&v, "nada", None, 1).is_none());
        assert!(b.sacar(&v[..1], "", Some("1"), 1).is_none(), "el único ya está puesto");
    }
}
