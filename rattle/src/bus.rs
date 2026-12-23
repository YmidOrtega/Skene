//! D-Bus a mano, lo justo para pedirle a systemd que abra, congele y cierre
//! programas: Rattle no puede arrancar procesos. También pregunta por la
//! extensión, que antes costaba abrir `gdbus`.

use std::{
    env,
    io::{self, Read, Write},
    os::unix::net::UnixStream,
    time::Duration,
};

const SYSTEMD: [&str; 3] =
    ["org.freedesktop.systemd1", "/org/freedesktop/systemd1", "org.freedesktop.systemd1.Manager"];

/// Un mensaje mayor que esto no es para nosotros.
const TOPE: usize = 1 << 20;

pub struct Escritor {
    b: Vec<u8>,
}

/// Un arreglo a medio escribir: dónde va su largo y dónde empieza.
pub struct Abierto {
    largo: usize,
    desde: usize,
}

impl Escritor {
    pub fn nuevo() -> Self {
        Self { b: Vec::new() }
    }

    fn alinear(&mut self, a: usize) {
        while self.b.len() % a != 0 {
            self.b.push(0);
        }
    }

    pub fn u32(&mut self, n: u32) {
        self.alinear(4);
        self.b.extend_from_slice(&n.to_le_bytes());
    }

    pub fn texto(&mut self, t: &str) {
        self.u32(t.len() as u32);
        self.b.extend_from_slice(t.as_bytes());
        self.b.push(0);
    }

    pub fn firma(&mut self, f: &str) {
        self.b.push(f.len() as u8);
        self.b.extend_from_slice(f.as_bytes());
        self.b.push(0);
    }

    pub fn abrir(&mut self, a: usize) -> Abierto {
        self.u32(0);
        let largo = self.b.len() - 4;
        self.alinear(a);
        Abierto { largo, desde: self.b.len() }
    }

    pub fn cerrar(&mut self, a: Abierto) {
        let n = (self.b.len() - a.desde) as u32;
        self.b[a.largo..a.largo + 4].copy_from_slice(&n.to_le_bytes());
    }

    fn textos(&mut self, todos: &[String]) {
        let a = self.abrir(4);
        for t in todos {
            self.texto(t);
        }
        self.cerrar(a);
    }

    fn propiedad(&mut self, nombre: &str, firma: &str) {
        self.alinear(8);
        self.texto(nombre);
        self.firma(firma);
    }

    fn campo(&mut self, numero: u8, firma: &str, valor: &str) {
        self.alinear(8);
        self.b.push(numero);
        self.firma(firma);
        if firma == "g" { self.firma(valor) } else { self.texto(valor) }
    }
}

fn u32_en(b: &[u8], i: usize) -> Option<usize> {
    let c = b.get(i..i.checked_add(4)?)?;
    Some(u32::from_le_bytes([c[0], c[1], c[2], c[3]]) as usize)
}

fn texto_en(b: &[u8], i: usize) -> Option<String> {
    let n = u32_en(b, i)?;
    let desde = i.checked_add(4)?;
    Some(String::from_utf8_lossy(b.get(desde..desde.checked_add(n)?)?).into_owned())
}

fn sube(n: usize, a: usize) -> usize {
    n.div_ceil(a) * a
}

pub struct Bus {
    s: UnixStream,
    serie: u32,
}

/// Un programa para abrir. Lo que no se dice queda como lo ponga systemd.
#[derive(Default)]
pub struct Programa {
    pub nombre: String,
    pub orden: Vec<String>,
    pub entorno: Vec<String>,
    pub entrada: String,
    pub salida: String,
    /// La unidad con la que vive y muere.
    pub con: String,
}

fn enchufe(otro: Option<String>) -> Option<String> {
    let dicho = otro.or_else(|| env::var("DBUS_SESSION_BUS_ADDRESS").ok()).unwrap_or_default();
    for parte in dicho.split(';') {
        if let Some(r) = parte.strip_prefix("unix:path=") {
            return Some(r.split(',').next()?.to_owned());
        }
    }
    Some(format!("{}/bus", env::var("XDG_RUNTIME_DIR").ok()?))
}

impl Bus {
    /// `quien` es tu número de usuario: el bus lo pide en letras de su hexadecimal.
    pub fn abrir(quien: u32, otro: Option<String>) -> io::Result<Self> {
        let camino = enchufe(otro).ok_or(io::ErrorKind::NotFound)?;
        let mut s = UnixStream::connect(camino)?;
        s.set_read_timeout(Some(Duration::from_secs(5)))?;
        let mut saludo = String::from("\0AUTH EXTERNAL ");
        for c in quien.to_string().bytes() {
            saludo.push_str(&format!("{c:02x}"));
        }
        saludo.push_str("\r\n");
        s.write_all(saludo.as_bytes())?;
        let mut linea = Vec::new();
        let mut uno = [0u8; 1];
        while !linea.ends_with(b"\r\n") && linea.len() < 512 {
            s.read_exact(&mut uno)?;
            linea.push(uno[0]);
        }
        if !linea.starts_with(b"OK ") {
            return Err(io::ErrorKind::PermissionDenied.into());
        }
        s.write_all(b"BEGIN\r\n")?;
        let mut bus = Self { s, serie: 0 };
        let destino = ["org.freedesktop.DBus", "/org/freedesktop/DBus", "org.freedesktop.DBus"];
        bus.llamar(&destino, "Hello", "", Escritor::nuevo())
            .map_err(|_| io::Error::from(io::ErrorKind::ConnectionRefused))?;
        Ok(bus)
    }

    /// Llama y espera la respuesta: su cuerpo, o el motivo del error.
    pub fn llamar(
        &mut self,
        a: &[&str; 3],
        metodo: &str,
        firma: &str,
        cuerpo: Escritor,
    ) -> Result<Vec<u8>, String> {
        self.serie += 1;
        let mut m = Escritor::nuevo();
        m.b.extend_from_slice(&[b'l', 1, 0, 1]);
        m.u32(cuerpo.b.len() as u32);
        m.u32(self.serie);
        let campos = m.abrir(8);
        m.campo(1, "o", a[1]);
        m.campo(2, "s", a[2]);
        m.campo(3, "s", metodo);
        m.campo(6, "s", a[0]);
        if !firma.is_empty() {
            m.campo(8, "g", firma);
        }
        m.cerrar(campos);
        m.alinear(8);
        m.b.extend_from_slice(&cuerpo.b);
        self.s.write_all(&m.b).map_err(|e| e.to_string())?;
        loop {
            let (tipo, a_quien, cuerpo) = self.recibir().map_err(|e| e.to_string())?;
            if a_quien != Some(self.serie as usize) {
                continue; // un aviso para otros
            }
            return match tipo {
                2 => Ok(cuerpo),
                _ => Err(texto_en(&cuerpo, 0).unwrap_or_default()),
            };
        }
    }

    fn recibir(&mut self) -> io::Result<(u8, Option<usize>, Vec<u8>)> {
        let roto = || io::Error::from(io::ErrorKind::InvalidData);
        let mut c = [0u8; 16];
        self.s.read_exact(&mut c)?;
        let largo = u32_en(&c, 4).ok_or_else(roto)?;
        let campos = u32_en(&c, 12).ok_or_else(roto)?;
        if c[0] != b'l' || largo > TOPE || campos > TOPE {
            return Err(roto());
        }
        let mut resto = vec![0u8; sube(campos, 8) + largo];
        self.s.read_exact(&mut resto)?;
        let cuerpo = resto.split_off(sube(campos, 8));
        Ok((c[1], responde(&resto[..campos]), cuerpo))
    }

    /// Abre un programa como unidad de systemd: vive en su propio grupo, así que
    /// nada de lo que abra puede quedar suelto.
    pub fn lanzar(&mut self, p: &Programa) -> Result<(), String> {
        let mut e = Escritor::nuevo();
        e.texto(&p.nombre);
        e.texto("replace");
        let todas = e.abrir(8);
        e.propiedad("CollectMode", "s");
        e.texto("inactive-or-failed");
        e.propiedad("KillSignal", "i");
        e.u32(9);
        for (nombre, valor) in [
            ("StandardInputFile", &p.entrada),
            ("StandardOutputFileToTruncate", &p.salida),
            ("StandardErrorFileToTruncate", &p.salida),
        ] {
            if !valor.is_empty() {
                e.propiedad(nombre, "s");
                e.texto(valor);
            }
        }
        e.propiedad("Environment", "as");
        e.textos(&p.entorno);
        if !p.con.is_empty() {
            for nombre in ["BindsTo", "After"] {
                e.propiedad(nombre, "as");
                e.textos(&[p.con.clone()]);
            }
        }
        // Tal cual: sin esto systemd cambiaría cada `$` del guion del video.
        e.propiedad("ExecStartEx", "a(sasas)");
        let ordenes = e.abrir(8);
        e.texto(p.orden.first().ok_or("sin programa")?);
        e.textos(&p.orden);
        e.textos(&["no-env-expand".to_owned()]);
        e.cerrar(ordenes);
        e.cerrar(todas);
        let auxiliares = e.abrir(8);
        e.cerrar(auxiliares);
        self.llamar(&SYSTEMD, "StartTransientUnit", "ssa(sv)a(sa(sv))", e).map(|_| ())
    }

    fn unidad(&mut self, metodo: &str, nombre: &str) -> Result<Vec<u8>, String> {
        let mut e = Escritor::nuevo();
        e.texto(nombre);
        self.llamar(&SYSTEMD, metodo, "s", e)
    }

    /// El núcleo congela el grupo entero de una vez, sin buscar procesos.
    pub fn congelar(&mut self, nombre: &str, si: bool) -> Result<(), String> {
        self.unidad(if si { "FreezeUnit" } else { "ThawUnit" }, nombre).map(|_| ())
    }

    pub fn existe(&mut self, nombre: &str) -> bool {
        self.unidad("GetUnit", nombre).is_ok()
    }

    /// Matar alcanza a uno congelado; parar cancela a uno que aún no arranca.
    pub fn cerrar(&mut self, nombre: &str) -> Result<(), String> {
        let mut e = Escritor::nuevo();
        e.texto(nombre);
        e.texto("all");
        e.u32(9);
        let _ = self.llamar(&SYSTEMD, "KillUnit", "ssi", e);
        let mut e = Escritor::nuevo();
        e.texto(nombre);
        e.texto("replace");
        self.llamar(&SYSTEMD, "StopUnit", "ss", e).map(|_| ())
    }

    pub fn extension(&mut self, id: &str) -> bool {
        let mut e = Escritor::nuevo();
        e.texto(id);
        let a = ["org.gnome.Shell", "/org/gnome/Shell", "org.gnome.Shell.Extensions"];
        self.llamar(&a, "GetExtensionInfo", "s", e).is_ok_and(|c| activa(&c))
    }
}

/// De los campos de una respuesta, a qué llamada contesta (el número 5).
fn responde(campos: &[u8]) -> Option<usize> {
    let mut i = 0;
    while i < campos.len() {
        let numero = campos[i];
        let firma = *campos.get(i + 2)?;
        let valor = i + 4;
        if numero == 5 {
            return u32_en(campos, valor);
        }
        // La cabecera mide 16: lo que aquí es múltiplo de 8, allá también.
        i = sube(match firma {
            b'u' => valor + 4,
            b'g' => valor + 2 + usize::from(*campos.get(valor)?),
            _ => valor.checked_add(5)?.checked_add(u32_en(campos, valor)?)?,
        }, 8);
    }
    None
}

/// En `a{sv}`, que `state` sea 1.0: activa.
fn activa(cuerpo: &[u8]) -> bool {
    let clave = b"\x05\0\0\0state\0\x01d\0";
    let Some(i) = cuerpo.windows(clave.len()).position(|v| v == clave) else { return false };
    let desde = sube(i + clave.len(), 8);
    cuerpo.get(desde..desde + 8).is_some_and(|b| b == 1.0f64.to_le_bytes())
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn el_largo_no_cuenta_el_relleno() {
        let mut e = Escritor::nuevo();
        let a = e.abrir(8);
        e.texto("ab");
        e.cerrar(a);
        assert_eq!(e.b, [7, 0, 0, 0, 0, 0, 0, 0, 2, 0, 0, 0, b'a', b'b', 0]);
    }

    #[test]
    fn una_respuesta_rota_no_tumba_nada() {
        for mala in [&b""[..], b"\x05", b"\x05\x01u\0", b"\x06\x01s\0\xff\xff\xff\xff", b"\x08\x01g"] {
            assert_eq!(responde(mala), None, "{mala:?}");
        }
        assert_eq!(responde(b"\x05\x01u\0\x07\0\0\0"), Some(7));
        assert!(!activa(b"\x05\0\0\0state\0\x01d\0"));
    }
}
