#!/usr/bin/env bash
# Un GNOME aparte e invisible: su bus, su configuración, su carpeta de datos.
#   aislado.sh <carpeta> <guion>   corre el guion dentro y lo apaga todo.
set -euo pipefail
raiz=$(cd "$(dirname "$0")/.." && pwd)
dir=$1 guion=$(realpath "$2")
mkdir -p "$dir"/{config/glib-2.0/settings,datos/gnome-shell/extensions,estado,cache}
rm -rf "$dir/run" # la llave de una Xwayland anterior dejaría al motor sin ventana
mkdir -p -m 700 "$dir/run"
ln -sfn "$raiz/extension" "$dir/datos/gnome-shell/extensions/skene@ymid"
ln -sfn "$raiz/pruebas/ojo@skene" "$dir/datos/gnome-shell/extensions/ojo@skene"
cat > "$dir/config/glib-2.0/settings/keyfile" <<K
[org/gnome/shell]
enabled-extensions=['skene@ymid', 'ojo@skene'${EXTRA:-}]
disable-user-extensions=false
welcome-dialog-last-shown-version='99'
${AJUSTES:-}
K
export XDG_CONFIG_HOME=$dir/config XDG_DATA_HOME=$dir/datos XDG_STATE_HOME=$dir/estado \
    XDG_CACHE_HOME=$dir/cache XDG_RUNTIME_DIR=$dir/run GSETTINGS_BACKEND=keyfile \
    SKENE=${SKENE:-$raiz/target/release/skene} DIR=$dir GUION=$guion
unset DISPLAY WAYLAND_DISPLAY XAUTHORITY DBUS_SESSION_BUS_ADDRESS
# Audio de mentira: parlantes y micrófono que no llevan a ningún aparato.
mkdir -p "$dir/config/wireplumber/wireplumber.conf.d"
cat > "$dir/config/wireplumber/wireplumber.conf.d/aislado.conf" <<K
wireplumber.profiles = { main = { hardware.audio = disabled, hardware.bluetooth = disabled, hardware.video-capture = disabled } }
K
unset PULSE_SERVER PIPEWIRE_REMOTE
exec dbus-run-session -- bash -c '
  (pipewire & wireplumber & sleep 0.6; pipewire-pulse & sleep 0.4
   for n in "parlantes Audio/Sink" "microfono Audio/Source/Virtual"; do set -- $n
     pw-cli create-node adapter "{ factory.name=support.null-audio-sink node.name=$1 media.class=$2 object.linger=true audio.position=[FL FR] }"; done; wait) >/dev/null 2>&1 & A=$!
  gnome-shell --headless --wayland --virtual-monitor 1920x1080 --wayland-display skene-prueba >"$DIR/shell.log" 2>&1 &
  G=$!
  ver() { gdbus call --session -d skene.Ojo -o /skene/Ojo -m skene.Ojo.Ver "$1" 2>&1; }
  export -f ver
  for _ in $(seq 100); do ver 1 >/dev/null 2>&1 && ver 1 | grep -q "^(" && break; sleep 0.1; done
  export WAYLAND_DISPLAY=skene-prueba
  export DISPLAY=$(ver "GLib.getenv(\"DISPLAY\")" | grep -o ":[0-9]*") XAUTHORITY=$(ls "$XDG_RUNTIME_DIR"/.mutter-Xwaylandauth* 2>/dev/null | head -1)
  bash "$GUION" || true
  pkill -P $$ -x skene || true
  # GNOME Shell antes que el audio: si lo pierde primero, a veces se cae al cerrarse (libgvc).
  kill $G; wait $G 2>/dev/null || true
  pkill -P $A || true'
