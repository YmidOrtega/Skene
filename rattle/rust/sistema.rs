//! Lo que la biblioteca de Rust no trae. Con Rattle se usa `src/sistema.rt`.

use std::{ffi::CString, os::raw::c_char};

unsafe extern "C" {
    safe fn getuid() -> u32;
    safe fn umask(modo: u32) -> u32;
    fn mkfifo(ruta: *const c_char, modo: u32) -> i32;
}

pub fn quien() -> u32 {
    getuid()
}

pub fn privado() {
    umask(0o077);
}

pub fn tubo(ruta: &str) -> bool {
    CString::new(ruta).is_ok_and(|r| unsafe { mkfifo(r.as_ptr(), 0o600) } == 0)
}
