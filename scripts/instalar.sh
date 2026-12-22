#!/bin/sh
# Instala Skene para el usuario actual. Sirve también para actualizar.
#   ./scripts/instalar.sh            compila e instala
#   ./scripts/instalar.sh --quitar   lo desinstala; deja tus fondos de Steam
set -eu
raiz=$(cd "$(dirname "$0")/.." && pwd)
datos=${XDG_DATA_HOME:-$HOME/.local/share}
extension=$datos/gnome-shell/extensions/skene@ymid
unidad=${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user/skene.service

# La lista de extensiones, sin exigir que GNOME ya conozca esta.
lista() {
    python3 - "$1" <<'P'
import ast, subprocess, sys
c = ["org.gnome.shell", "enabled-extensions"]
t = subprocess.check_output(["gsettings", "get", *c], text=True).strip().removeprefix("@as ")
v = [e for e in ast.literal_eval(t) if e != "skene@ymid"]
if sys.argv[1] == "poner":
    v.append("skene@ymid")
subprocess.check_call(["gsettings", "set", *c, repr(v)])
P
}

if [ "${1:-}" = --quitar ]; then
    systemctl --user disable --now skene 2>/dev/null || true
    lista sacar
    rm -f "$extension" "$unidad" "$HOME/.cargo/bin/skene"
    systemctl --user daemon-reload
    echo "Skene desinstalado. Su motor (se puede borrar): $datos/skene"
    exit 0
fi

command -v bwrap >/dev/null || { echo "falta bwrap: sudo apt install bubblewrap" >&2; exit 1; }
cargo build --release --manifest-path "$raiz/Cargo.toml"
install -Dm755 "$raiz/target/release/skene" "$HOME/.cargo/bin/skene"
install -Dm644 "$raiz/sistema/skene.service" "$unidad"
mkdir -p "$(dirname "$extension")"
ln -sfn "$raiz/extension" "$extension"
lista poner
systemctl --user daemon-reload
systemctl --user enable skene
systemctl --user restart skene
gnome-extensions info skene@ymid >/dev/null 2>&1 ||
    echo "Falta un paso: cierra sesión y vuelve a entrar, para que GNOME cargue la extensión."
