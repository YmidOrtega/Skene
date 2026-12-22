#!/usr/bin/env bash
# Instala Skene para el usuario actual, con todo lo que necesita. Repetirlo lo actualiza.
#   ./scripts/instalar.sh            instala
#   ./scripts/instalar.sh --quitar   lo desinstala; deja tus fondos de Steam
set -euo pipefail
raiz=$(cd "$(dirname "$0")/.." && pwd)
datos=${XDG_DATA_HOME:-$HOME/.local/share}
extension=$datos/gnome-shell/extensions/skene@ymid
unidad=${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user/skene.service
programa=$HOME/.local/bin/skene
rust=1.88 # la mínima que compila Skene

dice() { printf '\033[1m%s\033[0m\n' "$*"; }
muere() { printf 'Skene: %s\n' "$*" >&2; exit 1; }
hay() { command -v "$1" >/dev/null 2>&1; }
como_root() { if [ "$(id -u)" = 0 ]; then "$@"; else sudo "$@"; fi; }
usuario() { systemctl --user "$@" 2>/dev/null; }

# La lista de extensiones, sin exigir que GNOME ya conozca esta.
lista() {
    gjs -c '
        const s = new imports.gi.Gio.Settings({schema_id: "org.gnome.shell"});
        const v = s.get_strv("enabled-extensions").filter(e => e !== "skene@ymid");
        s.set_strv("enabled-extensions", ARGV[0] === "poner" ? [...v, "skene@ymid"] : v);
        if (ARGV[0] === "poner")
            s.set_boolean("disable-user-extensions", false);
        imports.gi.Gio.Settings.sync();' "$1"
}

if [ "${1:-}" = --quitar ]; then
    usuario disable --now skene || true
    lista sacar
    rm -rf "$extension" "${XDG_CACHE_HOME:-$HOME/.cache}/skene"
    rm -f "$unidad" "$programa"
    usuario daemon-reload || true
    echo "Skene desinstalado. Su motor y sus ajustes, si los quieres borrar:"
    echo "  $datos/skene  ${XDG_STATE_HOME:-$HOME/.local/state}/skene"
    exit 0
fi
[ "$(uname -m)" = x86_64 ] || muere "Wallpaper Engine solo corre en x86_64"
hay gnome-shell || muere "esto es para GNOME, y aquí no está"
version=$(gnome-shell --version | grep -oE '[0-9]+' | head -1)
grep -q "\"$version\"" "$raiz/extension/metadata.json" ||
    muere "GNOME $version no está entre los probados (45 a 51)"

# --- Lo que necesita del sistema -------------------------------------------------
# Se revisa por lo que hace falta, no por el nombre del paquete.
elemento() {
    hay gjs && gjs -c 'imports.gi.versions.Gst = "1.0"; const G = imports.gi.Gst; G.init(null);
        imports.gi.GstPbutils;
        imports.system.exit(ARGV.every(e => G.ElementFactory.find(e)) ? 0 : 1)' "$@" >/dev/null 2>&1
}
falta() {
    for p in bwrap gjs gdbus pipewire pw-cli cc; do hay "$p" || return 0; done
    elemento parsebin matroskademux qtdemux glimagesinkelement pulsesink h264parse || return 0
    ! elemento avdec_h264 && ! elemento nvh264dec && ! elemento vah264dec && ! elemento openh264dec
}
paquetes() {
    if hay apt-get; then
        como_root apt-get update -q
        como_root apt-get install -y --no-install-recommends bubblewrap gjs libglib2.0-bin pipewire \
            gcc libc6-dev ca-certificates curl gir1.2-gstreamer-1.0 gir1.2-gst-plugins-base-1.0 \
            gstreamer1.0-plugins-base gstreamer1.0-plugins-good gstreamer1.0-plugins-bad \
            gstreamer1.0-gl gstreamer1.0-pulseaudio gstreamer1.0-libav
    elif hay dnf; then
        como_root dnf install -y bubblewrap gjs glib2 pipewire pipewire-utils gcc curl gstreamer1-plugins-base \
            gstreamer1-plugins-good gstreamer1-plugins-bad-free gstreamer1-plugin-libav \
            gstreamer1-plugin-openh264
    elif hay pacman; then
        como_root pacman -S --needed --noconfirm bubblewrap gjs glib2 pipewire gcc curl \
            gst-plugins-base gst-plugins-good gst-plugins-bad gst-libav
    elif hay zypper; then
        como_root zypper --non-interactive install bubblewrap gjs glib2-tools pipewire pipewire-tools gcc curl \
            gstreamer-plugins-base gstreamer-plugins-good gstreamer-plugins-bad gstreamer-plugins-libav \
            typelib-1_0-Gst-1_0 typelib-1_0-GstPbutils-1_0
    else
        muere "no conozco tu gestor de paquetes. Instala: bubblewrap, gjs, pipewire, gcc y los
       complementos base, good, bad y libav de GStreamer; luego repite."
    fi
}
if falta; then
    dice "Instalo lo que falta del sistema"
    paquetes
    for p in bwrap gjs gdbus pipewire pw-cli cc; do hay "$p" || muere "sigue faltando $p"; done
    ! falta || echo "Aviso: a GStreamer aún le falta algo; algunos videos podrían no abrir."
fi

# --- El programa -----------------------------------------------------------------
sirve() {
    hay cargo && [ "$(printf '%s\n' "$rust" "$(cargo --version | cut -d' ' -f2)" | sort -V | head -1)" = "$rust" ]
}
obra=$(mktemp -d)
trap 'rm -rf "$obra"' EXIT
if ! sirve; then
    dice "Traigo Rust solo para compilar; se borra al terminar"
    base=https://static.rust-lang.org/rustup/dist/x86_64-unknown-linux-gnu/rustup-init
    curl -fsSL --proto '=https' -o "$obra/rustup-init" "$base"
    suma=$(curl -fsSL --proto '=https' "$base.sha256" | cut -d' ' -f1)
    echo "$suma  $obra/rustup-init" | sha256sum -c --quiet || muere "la descarga de Rust llegó dañada"
    chmod +x "$obra/rustup-init"
    export RUSTUP_HOME=$obra/rustup CARGO_HOME=$obra/cargo
    "$obra/rustup-init" -y -q --profile minimal --no-modify-path >/dev/null 2>&1 ||
        muere "no pude preparar Rust"
    PATH=$obra/cargo/bin:$PATH
fi
dice "Compilo"
cargo build --release --locked --manifest-path "$raiz/Cargo.toml" --target-dir "$obra/target"

dice "Instalo"
install -Dm755 "$obra/target/release/skene" "$programa"
install -Dm644 "$raiz/sistema/skene.service" "$unidad"
# De cuando se instalaba junto a cargo y la extensión era un enlace al repositorio.
rm -f "$HOME/.cargo/bin/skene"
rm -rf "$extension"
mkdir -p "$extension"
cp "$raiz"/extension/* "$extension/"
lista poner
if usuario daemon-reload; then
    usuario enable skene || true
    usuario restart skene || true
fi

# --- Lo que solo puedes hacer tú ---------------------------------------------------
dice "Listo"
if gjs -c 'const s = new imports.gi.Gio.Settings({schema_id: "org.gnome.shell"});
    imports.system.exit(s.get_strv("enabled-extensions").includes("wallpapi@shalnark") ? 0 : 1)'; then
    echo "· Wallpapi usa el mismo atajo; Skene ya trae su carrusel: gnome-extensions disable wallpapi@shalnark"
fi
pendiente=$(gdbus call --session --timeout 5 --dest org.gnome.Shell --object-path /org/gnome/Shell \
    --method org.gnome.Shell.Extensions.GetExtensionInfo skene@ymid 2>/dev/null || true)
echo "· Cierra sesión y vuelve a entrar$([[ $pendiente == *"'state'"* ]] && echo ', para cargar esta versión' || true)."
echo "· Super+Shift+W abre el carrusel. Los ajustes están en la app Extensiones."
falta_steam=$("$programa" falta)
[ -z "$falta_steam" ] || echo "· Para los animados: $falta_steam"
