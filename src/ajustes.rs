use std::{fs, path::Path};

use serde_json::{Map, Value, json};

const CON_CONTROL: [&str; 5] = ["bool", "slider", "combo", "color", "textinput"];

pub type Cambios = Map<String, Value>;

fn propiedades(proyecto: &Value) -> impl Iterator<Item = (&String, &Value)> {
    proyecto
        .pointer("/general/properties")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
        .filter(|(clave, _)| *clave != "schemecolor")
}

fn tipo(p: &Value) -> &str {
    p.get("type").and_then(Value::as_str).unwrap_or_default()
}

pub fn cuantos(proyecto: &Value) -> usize {
    propiedades(proyecto)
        .filter(|(_, p)| CON_CONTROL.contains(&tipo(p)))
        .count()
}

pub fn proyecto(carpeta: &Path) -> Option<Value> {
    let texto = fs::read_to_string(carpeta.join("project.json")).ok()?;
    serde_json::from_str(texto.trim_start_matches('\u{feff}')).ok()
}

fn rotulo(html: &str) -> String {
    let mut limpio = String::new();
    let mut resto = html;
    while let Some(i) = resto.find('<') {
        limpio.push_str(&resto[..i]);
        limpio.push(' ');
        resto = resto[i..].find('>').map_or("", |f| &resto[i + f + 1..]);
    }
    limpio.push_str(resto);
    for (de, a) in [
        ("&nbsp;", " "),
        ("&lt;", "<"),
        ("&gt;", ">"),
        ("&quot;", "\""),
        ("&amp;", "&"),
    ] {
        limpio = limpio.replace(de, a);
    }
    let limpio: String = limpio
        .chars()
        .map(|c| if c.is_control() { ' ' } else { c })
        .collect();
    limpio
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .chars()
        .take(400)
        .collect()
}

fn numero(p: &Value, campo: &str, normal: f64) -> f64 {
    p.get(campo)
        .and_then(Value::as_f64)
        .filter(|n| n.is_finite())
        .unwrap_or(normal)
}

fn limites(p: &Value) -> (f64, f64) {
    let min = numero(p, "min", 0.0);
    (min, numero(p, "max", 100.0).max(min))
}

fn opciones(p: &Value) -> impl Iterator<Item = &Value> {
    p.get("options")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
}

fn traducir(texto: &str, idioma: &Path, frases: &mut Option<Value>) -> String {
    if !texto.starts_with("ui_") {
        return texto.to_owned();
    }
    frases
        .get_or_insert_with(|| {
            let leido = fs::read_to_string(idioma).unwrap_or_default();
            serde_json::from_str(leido.trim_start_matches('\u{feff}')).unwrap_or_default()
        })
        .get(texto)
        .and_then(Value::as_str)
        .unwrap_or(texto)
        .to_owned()
}

pub fn panel(proyecto: &Value, cambios: &Cambios, idioma: &Path) -> Value {
    let mut frases = None;
    let mut todas: Vec<_> = propiedades(proyecto).collect();
    todas.sort_by(|(_, a), (_, b)| {
        let lugar = |p| (numero(p, "order", 0.0), numero(p, "index", 0.0));
        lugar(a)
            .partial_cmp(&lugar(b))
            .unwrap_or(std::cmp::Ordering::Equal)
    });
    todas
        .into_iter()
        .filter(|(_, p)| CON_CONTROL.contains(&tipo(p)) || matches!(tipo(p), "group" | "text"))
        .map(|(clave, p)| {
            let normal = p.get("value").cloned().unwrap_or_default();
            let mut fila = json!({
                "clave": clave,
                "tipo": tipo(p),
                "texto": rotulo(&traducir(p.get("text").and_then(Value::as_str).unwrap_or(clave), idioma, &mut frases)),
                "si": p.get("condition").and_then(Value::as_str).unwrap_or_default(),
                "valor": cambios.get(clave).unwrap_or(&normal),
                "normal": normal,
            });
            match tipo(p) {
                "slider" => {
                    let (min, max) = limites(p);
                    let entero = !p.get("fraction").and_then(Value::as_bool).unwrap_or(false);
                    let paso = numero(p, "step", if entero { 1.0 } else { (max - min) / 100.0 });
                    fila["min"] = min.into();
                    fila["max"] = max.into();
                    fila["paso"] = if paso > 0.0 { paso } else { 1.0 }.into();
                }
                "combo" => {
                    fila["opciones"] = opciones(p)
                        .map(|o| {
                            let nombre = o.get("label").and_then(Value::as_str).unwrap_or_default();
                            json!([o.get("value"), rotulo(nombre)])
                        })
                        .collect();
                }
                _ => {}
            }
            fila
        })
        .collect()
}

fn vale(p: &Value, valor: &Value) -> bool {
    match tipo(p) {
        "bool" => valor.is_boolean(),
        "slider" => {
            let (min, max) = limites(p);
            valor.as_f64().is_some_and(|n| (min..=max).contains(&n))
        }
        "combo" => opciones(p).any(|o| o.get("value") == Some(valor)),
        "color" => valor.as_str().is_some_and(|t| {
            let partes: Vec<_> = t.split(' ').map(str::parse::<f64>).collect();
            partes.len() == 3
                && partes
                    .iter()
                    .all(|n| n.as_ref().is_ok_and(|n| (0.0..=1.0).contains(n)))
        }),
        "textinput" => valor
            .as_str()
            .is_some_and(|t| t.chars().count() <= 200 && !t.contains(char::is_control)),
        _ => false,
    }
}

pub fn cambiar(
    proyecto: &Value,
    cambios: &mut Cambios,
    clave: &str,
    valor: Value,
) -> Result<(), String> {
    let (_, p) = propiedades(proyecto)
        .find(|(c, _)| *c == clave)
        .ok_or_else(|| format!("este fondo no tiene el ajuste «{clave}»"))?;
    let normal = p.get("value");
    if normal == Some(&valor)
        || (valor.is_f64() && normal.and_then(Value::as_f64) == valor.as_f64())
    {
        cambios.remove(clave);
    } else if vale(p, &valor) {
        cambios.insert(clave.to_owned(), valor);
    } else {
        return Err(format!("«{clave}» no admite ese valor"));
    }
    Ok(())
}

pub fn vigentes(proyecto: &Value, guardado: &str) -> Cambios {
    let mut cambios = Cambios::new();
    if let Ok(Value::Object(viejos)) = serde_json::from_str(guardado) {
        for (clave, valor) in viejos {
            let _ = cambiar(proyecto, &mut cambios, &clave, valor);
        }
    }
    cambios
}

pub fn puestos(mut proyecto: Value, cambios: Cambios) -> Value {
    for (clave, valor) in cambios {
        proyecto["general"]["properties"][clave]["value"] = valor;
    }
    proyecto
}

pub fn normales(proyecto: &Value, cambios: &Cambios) -> Cambios {
    propiedades(proyecto)
        .filter(|(c, _)| cambios.contains_key(*c))
        .filter_map(|(c, p)| Some((c.clone(), p.get("value")?.clone())))
        .collect()
}

fn seguro(t: &str) -> String {
    let mut s = String::from('"');
    for c in t.encode_utf16() {
        match u8::try_from(c) {
            Ok(b) if b.is_ascii_alphanumeric() || b" ._-".contains(&b) => s.push(b.into()),
            _ => s.push_str(&format!("\\u{c:04x}")),
        }
    }
    s + "\""
}

/// JSON para un `.bat`: lo que no es letra, número o espacio va por su código, y así
/// ningún texto puede volverse una orden.
pub fn texto(cambios: &Cambios) -> String {
    let pares: Vec<_> = cambios
        .iter()
        .map(|(c, v)| {
            format!(
                "{}:{}",
                seguro(c),
                v.as_str().map_or_else(|| v.to_string(), seguro)
            )
        })
        .collect();
    format!("{{{}}}", pares.join(","))
}

#[cfg(test)]
mod pruebas {
    use super::*;

    fn fondo() -> Value {
        json!({"general": {"properties": {
            "schemecolor": {"type": "color", "value": "0 0 0"},
            "lluvia": {"type": "bool", "value": true, "text": "<b>Lluvia</b><br/>&amp; viento", "order": 2},
            "fuerza": {"type": "slider", "value": 5, "min": 0, "max": 10, "order": 1, "condition": "lluvia.value"},
            "modo": {"type": "combo", "value": "1", "options": [{"label": "Uno", "value": "1"}, {"label": "Dos", "value": "2"}]},
            "tinte": {"type": "color", "value": "1 1 1"},
            "nota": {"type": "textinput", "value": ""},
            "foto": {"type": "scenetexture", "value": ""},
        }}})
    }

    #[test]
    fn el_panel_sigue_el_orden_y_limpia_los_rotulos() {
        let p = panel(&fondo(), &Cambios::new(), Path::new("/no"));
        let claves: Vec<_> = p
            .as_array()
            .unwrap()
            .iter()
            .map(|f| f["clave"].as_str().unwrap())
            .collect();
        assert_eq!(claves, ["modo", "nota", "tinte", "fuerza", "lluvia"]);
        assert_eq!(p[4]["texto"], "Lluvia & viento");
        assert_eq!(p[3]["si"], "lluvia.value");
        assert_eq!(cuantos(&fondo()), 5);
        assert_eq!(rotulo("a <img src=x"), "a");
    }

    #[test]
    fn solo_entra_lo_que_el_fondo_admite() {
        let (f, mut c) = (fondo(), Cambios::new());
        for (clave, malo) in [
            ("lluvia", json!("si")),
            ("fuerza", json!(11)),
            ("modo", json!("3")),
            ("tinte", json!("1 1")),
            ("tinte", json!("1 1 NaN")),
            ("nota", json!("a\nb")),
            ("foto", json!("/etc/passwd")),
            ("otro", json!(true)),
        ] {
            assert!(
                cambiar(&f, &mut c, clave, malo.clone()).is_err(),
                "{clave} {malo}"
            );
        }
        assert!(c.is_empty());
        cambiar(&f, &mut c, "fuerza", json!(7.5)).unwrap();
        cambiar(&f, &mut c, "tinte", json!("1 0.5 0")).unwrap();
        assert_eq!(c.len(), 2);
        assert_eq!(
            puestos(f.clone(), c.clone()).pointer("/general/properties/fuerza/value"),
            Some(&json!(7.5))
        );
        cambiar(&f, &mut c, "fuerza", json!(5)).unwrap();
        assert_eq!(c.len(), 1, "volver al de siempre no guarda nada");
    }

    #[test]
    fn lo_guardado_que_ya_no_encaja_se_olvida() {
        let c = vigentes(&fondo(), r#"{"modo":"2","fuerza":99,"ya_no_esta":true}"#);
        assert_eq!(Value::Object(c), json!({"modo": "2"}));
        assert!(vigentes(&fondo(), "roto").is_empty());
    }

    #[test]
    fn ningun_texto_se_vuelve_una_orden() {
        let mut c = Cambios::new();
        c.insert("nota".into(), json!("a\" & del %PATH% )~END ñ😀"));
        c.insert("on".into(), json!(true));
        let t = texto(&c);
        assert!(
            !t.contains(['&', '%', '^', '|', '<', '>', '!', '(', ')']),
            "{t}"
        );
        assert_eq!(serde_json::from_str::<Value>(&t).unwrap(), Value::Object(c));
    }
}
