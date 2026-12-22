# Oído y ratón: con parlantes, micrófono y cursor de mentira.
listo() { for _ in $(seq 100); do ver '!!skene?._ventana' | grep -q true && break; sleep 0.1; done; }
foto() { ver "foto('$DIR/$1.png')" >/dev/null; }
cables() { pw-link -l | awk '/^[^ ]/{n=$1} /\|/{print n $1 $2}' | grep -vE '^(parlantes|microfono)' | sort | sed -n '/FL/p' | xargs; }
nivel() { timeout 1.5 pw-record -P '{ stream.capture.sink=true }' --target parlantes --format s16 "$DIR/n.wav" 2>/dev/null; python3 -c "
import array,sys;d=array.array('h',open('$DIR/n.wav','rb').read()[4000:-1 or None][:200000//2*2]);print(max(map(abs,d)) if d else 'nada')"; }
mover() { ver "(()=>{globalThis._r??=Clutter.get_default_backend().get_default_seat().create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);_r.notify_absolute_motion(GLib.get_monotonic_time(),$1,$2)})()" >/dev/null; sleep "${3:-0.4}"; }
equis() { python3 - <<'P'
import ctypes as C
X=C.CDLL('libX11.so.6'); X.XOpenDisplay.restype=C.c_void_p; d=C.c_void_p(X.XOpenDisplay(None)); X.XDefaultRootWindow.restype=C.c_ulong; a,b=C.c_ulong(),C.c_ulong(); v=[C.c_int() for _ in range(4)]; m=C.c_uint()
X.XQueryPointer(d,C.c_ulong(X.XDefaultRootWindow(d)),C.byref(a),C.byref(b),*[C.byref(i) for i in v],C.byref(m)); print(v[0].value,v[1].value)
P
}
cpu() { local p=$(pgrep -n -f '^[^ ]*wallpaper64.exe') a b; a=$(awk '{print $14+$15}' /proc/$p/stat); sleep 2; b=$(awk '{print $14+$15}' /proc/$p/stat); echo "$(( (b-a)/2 ))%"; }
ver 'Main.overview.hide()' >/dev/null
"$SKENE" servicio 2>"$DIR/serv.log" & S=$!
sleep 1; "$SKENE" pon 1534369668; listo; sleep 4
echo "suena: $(cables) | nivel $(nivel)"
echo "aviso de micrófono: $(ver 'Main.panel.statusArea.quickSettings._volumeInput?._indicator?.visible')  fps $(grep -o '"fps":[ 0-9]*' "$DIR/datos/skene/motor/config.json")"
"$SKENE" sonido no; sleep 0.3; listo; sleep 4; echo "mudo: $(cables) | nivel $(nivel) | cpu a $(grep -o '"fps":[ 0-9]*' "$DIR/datos/skene/motor/config.json"): $(cpu)"
"$SKENE" pon 3031680243; sleep 0.3; listo; sleep 4; foto m0; sleep 0.4; foto m1
pw-play --target parlantes "$DIR/ritmo.wav" & sleep 1.6; foto m2; sleep 0.45; foto m3; wait %2 2>/dev/null
echo "baila: $(cables)"
"$SKENE" pon 3243669151; sleep 0.3; listo; sleep 5
mover 15 540 1.5; echo "ratón en 15 540, X dice $(equis)"; foto r1
mover 1900 1000 1.5; echo "ratón en 1900 1000, X dice $(equis), el real $(ver 'global.get_pointer().slice(0,2)')"; foto r2
gnome-text-editor --standalone >/dev/null 2>&1 & E=$!; for _ in $(seq 40); do ver 'global.display.get_tab_list(0,null).length' | grep -q "'1'" && break; sleep 0.25; done; sleep 1
mover 960 540; echo "sobre una ventana, X sigue en $(equis)"; kill $E
"$SKENE" sonido si; "$SKENE" pon 827961360; sleep 0.3; listo; sleep 2.5; echo "video: $(cables) | nivel $(nivel)"
"$SKENE" pon 3165339302; sleep 0.3; listo; sleep 2; foto v; echo "video sin audio: $("$SKENE" estado) $(ver '[...skene._copias].map(c=>c.opacity)')"
"$SKENE" quita; sleep 0.4; echo "al quitar quedan: $(pgrep -fc 'skene/sonido.conf') puertas, $(ls "$XDG_RUNTIME_DIR" | grep -c skene-sonido) enchufes"; kill $S
