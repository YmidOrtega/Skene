//! JSON, lo justo: leer lo que escriben Steam, `PipeWire` y el motor, y
//! devolver un ajuste cambiado sin tocar lo demás. Los números se guardan como
//! venían escritos.

pub enum Json {
    Nulo,
    Logico(bool),
    Numero(String),
    Texto(String),
    Lista(Vec<Json>),
    Objeto(Vec<(String, Json)>),
}

/// Más hondo que esto es alguien probando a desbordar la pila.
const FONDO: u32 = 100;

struct Lector<'a> {
    b: &'a [u8],
    i: usize,
}

pub fn leer(texto: &str) -> Option<Json> {
    let mut l = Lector { b: texto.as_bytes(), i: 0 };
    let v = l.valor(0)?;
    l.blancos();
    if l.i == l.b.len() { Some(v) } else { None }
}

impl Lector<'_> {
    fn mira(&self) -> u8 {
        self.b.get(self.i).copied().unwrap_or(0)
    }

    fn blancos(&mut self) {
        while matches!(self.mira(), b' ' | b'\n' | b'\r' | b'\t') {
            self.i += 1;
        }
    }

    fn come(&mut self, c: u8) -> Option<()> {
        self.blancos();
        if self.mira() != c {
            return None;
        }
        self.i += 1;
        Some(())
    }

    fn palabra(&mut self, p: &str, v: Json) -> Option<Json> {
        if !self.b.get(self.i..)?.starts_with(p.as_bytes()) {
            return None;
        }
        self.i += p.len();
        Some(v)
    }

    fn valor(&mut self, hondo: u32) -> Option<Json> {
        if hondo > FONDO {
            return None;
        }
        self.blancos();
        match self.mira() {
            b'{' => self.objeto(hondo),
            b'[' => self.lista(hondo),
            b'"' => Some(Json::Texto(self.texto()?)),
            b't' => self.palabra("true", Json::Logico(true)),
            b'f' => self.palabra("false", Json::Logico(false)),
            b'n' => self.palabra("null", Json::Nulo),
            _ => self.numero(),
        }
    }

    fn objeto(&mut self, hondo: u32) -> Option<Json> {
        self.come(b'{')?;
        let mut todos = Vec::new();
        self.blancos();
        if self.mira() == b'}' {
            self.i += 1;
            return Some(Json::Objeto(todos));
        }
        loop {
            self.blancos();
            let clave = self.texto()?;
            self.come(b':')?;
            todos.push((clave, self.valor(hondo + 1)?));
            self.blancos();
            if self.mira() == b'}' {
                self.i += 1;
                return Some(Json::Objeto(todos));
            }
            self.come(b',')?;
        }
    }

    fn lista(&mut self, hondo: u32) -> Option<Json> {
        self.come(b'[')?;
        let mut todos = Vec::new();
        self.blancos();
        if self.mira() == b']' {
            self.i += 1;
            return Some(Json::Lista(todos));
        }
        loop {
            todos.push(self.valor(hondo + 1)?);
            self.blancos();
            if self.mira() == b']' {
                self.i += 1;
                return Some(Json::Lista(todos));
            }
            self.come(b',')?;
        }
    }

    fn cifras(&mut self) -> usize {
        let desde = self.i;
        while self.mira().is_ascii_digit() {
            self.i += 1;
        }
        self.i - desde
    }

    fn numero(&mut self) -> Option<Json> {
        let desde = self.i;
        if self.mira() == b'-' {
            self.i += 1;
        }
        let cero = self.mira() == b'0';
        let n = self.cifras();
        if n == 0 || (cero && n > 1) {
            return None;
        }
        if self.mira() == b'.' {
            self.i += 1;
            if self.cifras() == 0 {
                return None;
            }
        }
        if matches!(self.mira(), b'e' | b'E') {
            self.i += 1;
            if matches!(self.mira(), b'+' | b'-') {
                self.i += 1;
            }
            if self.cifras() == 0 {
                return None;
            }
        }
        Some(Json::Numero(String::from_utf8(self.b[desde..self.i].to_vec()).ok()?))
    }

    fn hexa(&mut self) -> Option<u32> {
        let mut n = 0;
        for _ in 0..4 {
            n = n * 16 + char::from(self.mira()).to_digit(16)?;
            self.i += 1;
        }
        Some(n)
    }

    fn texto(&mut self) -> Option<String> {
        if self.mira() != b'"' {
            return None;
        }
        self.i += 1;
        let mut t = Vec::new();
        loop {
            let c = *self.b.get(self.i)?;
            self.i += 1;
            match c {
                b'"' => return String::from_utf8(t).ok(),
                b'\\' => {
                    let c = self.escape()?;
                    let mut letra = [0u8; 4];
                    t.extend_from_slice(c.encode_utf8(&mut letra).as_bytes());
                }
                0..=0x1f => return None,
                _ => t.push(c),
            }
        }
    }

    fn escape(&mut self) -> Option<char> {
        let c = self.mira();
        self.i += 1;
        Some(match c {
            b'"' => '"',
            b'\\' => '\\',
            b'/' => '/',
            b'b' => '\u{8}',
            b'f' => '\u{c}',
            b'n' => '\n',
            b'r' => '\r',
            b't' => '\t',
            b'u' => {
                let a = self.hexa()?;
                if !(0xd800..0xdc00).contains(&a) {
                    return char::from_u32(a);
                }
                // Los caracteres raros vienen en dos mitades.
                if self.mira() != b'\\' || self.b.get(self.i + 1) != Some(&b'u') {
                    return None;
                }
                self.i += 2;
                let b = self.hexa()?;
                if !(0xdc00..0xe000).contains(&b) {
                    return None;
                }
                return char::from_u32(0x10000 + ((a - 0xd800) << 10) + (b - 0xdc00));
            }
            _ => return None,
        })
    }
}

impl Json {
    pub fn campo(&self, clave: &str) -> Option<&Json> {
        match self {
            Json::Objeto(todos) => {
                // Repetida, manda la última, como en todas partes.
                for (k, v) in todos.iter().rev() {
                    if k.as_str() == clave {
                        return Some(v);
                    }
                }
                None
            }
            _ => None,
        }
    }

    pub fn campo_mut(&mut self, clave: &str) -> Option<&mut Json> {
        match self {
            Json::Objeto(todos) => {
                let i = todos.iter().rposition(|(k, _)| k.as_str() == clave)?;
                Some(&mut todos[i].1)
            }
            _ => None,
        }
    }

    pub fn texto(&self) -> &str {
        match self {
            Json::Texto(t) => t.as_str(),
            _ => "",
        }
    }

    pub fn numero(&self) -> &str {
        match self {
            Json::Numero(n) => n.as_str(),
            _ => "",
        }
    }

    pub fn lista(&self) -> &[Json] {
        match self {
            Json::Lista(todos) => todos.as_slice(),
            _ => &[],
        }
    }

    pub fn escribir(&self, a: &mut String) {
        match self {
            Json::Nulo => a.push_str("null"),
            Json::Logico(v) => a.push_str(if *v { "true" } else { "false" }),
            Json::Numero(n) => a.push_str(n),
            Json::Texto(t) => entre_comillas(t, a),
            Json::Lista(todos) => {
                a.push('[');
                for (i, v) in todos.iter().enumerate() {
                    if i > 0 {
                        a.push(',');
                    }
                    v.escribir(a);
                }
                a.push(']');
            }
            Json::Objeto(todos) => {
                a.push('{');
                for (i, (k, v)) in todos.iter().enumerate() {
                    if i > 0 {
                        a.push(',');
                    }
                    entre_comillas(k, a);
                    a.push(':');
                    v.escribir(a);
                }
                a.push('}');
            }
        }
    }
}

fn entre_comillas(t: &str, a: &mut String) {
    a.push('"');
    for c in t.chars() {
        match c {
            '"' => a.push_str("\\\""),
            '\\' => a.push_str("\\\\"),
            c if (c as u32) < 0x20 => a.push_str(&format!("\\u{:04x}", c as u32)),
            c => a.push(c),
        }
    }
    a.push('"');
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn devuelve_lo_mismo_que_leyo() {
        let t = r#"{"a":[1,-2.50e+3,true,null,{}],"ñ":"x\"\\\u0007","b":[]}"#;
        let mut s = String::new();
        leer(t).unwrap().escribir(&mut s);
        assert_eq!(s, t);
        assert_eq!(leer(r#" "\ud83d\ude00\/" "#).unwrap().texto(), "😀/");
    }

    #[test]
    fn lo_roto_no_se_adivina() {
        for malo in [
            "", "{", "[1,]", "{\"a\"}", "01", "1.", "-", "tru", "\"a", "\"\\x\"", "\"\n\"", "1 2",
            r#""\ud800""#, r#""\ud800\u0041""#, "nul", "{,}", "[",
        ] {
            assert!(leer(malo).is_none(), "{malo:?}");
        }
        assert!(leer(&"[".repeat(100_000)).is_none());
    }
}
