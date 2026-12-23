# De escena a escena el motor es el mismo y GNOME no se congela; y si un fondo lo
# tumba, vuelve el anterior sin dejar el aviso de error en pantalla.
# ESCENAS=<dos escenas sin ajustes guardados>, TUMBA=<una que lo tumbe>
. "$(dirname "$0")/teclado.sh"
read -r UNA OTRA <<<"${ESCENAS:-3299228616 3031680243}"
TUMBA=${TUMBA:-3504922054} mal=0
espera() { local r; for _ in $(seq "${3:-100}"); do r=$(ver "Boolean($2)"); [[ $r == "('true',)" ]] && { echo "bien  $1"; return; }; sleep .1; done; echo "MAL   $1 -> $r"; mal=1; }
es() { [[ $2 == "$3" ]] && echo "bien  $1" || { echo "MAL   $1: $2, no $3"; mal=1; }; }
distintas() { python3 -c "
import sys
from PIL import Image, ImageChops, ImageStat
a, b = [Image.open(f'$DIR/{x}.png').convert('RGB').resize((160, 90)) for x in sys.argv[1:]]
print('si' if max(ImageStat.Stat(ImageChops.difference(a, b)).mean) > 12 else 'no')" "$1" "$2"; }
quietos() { ps -eo stat=,comm= | awk '/wallpaper64/{print substr($1,1,1)}' | grep -c T; }
ver 'Main.overview.hide()' >/dev/null
# Un actor que se mueve siempre: cada vuelta del bucle principal deja su hora.
ver '(globalThis._m=new Clutter.Actor({width:9,height:9}),Main.uiGroup.add_child(_m),globalThis._peor=0,globalThis._a=0,GLib.timeout_add(0,4,()=>{const n=GLib.get_monotonic_time();if(_a)_peor=Math.max(_peor,(n-_a)/1000);_a=n;_m.x=(_m.x+3)%800;return true}),1)' >/dev/null
"$SKENE" servicio 2>"$DIR/serv.log" & S=$!; sleep .8
"$SKENE" pon "$UNA" >/dev/null; espera "se asoma la primera" 'skene._asomado&&skene._visto==="1"'; sleep 4
V=$(ver 'skene._ventana.get_id()'); foto antes; ver '_peor=0' >/dev/null
"$SKENE" pon "$OTRA" >/dev/null; sleep 4; foto despues
echo "RES peor pausa de GNOME: $(ver 'Math.round(_peor)') ms"
espera "GNOME no se congela" '_peor<40' 1
es "es la misma ventana" "$(ver 'skene._ventana.get_id()')" "$V"
es "y otro fondo" "$(distintas antes despues)" si
gjs -c 'imports.gi.versions.Gtk="4.0";const {Gtk,GLib}=imports.gi;Gtk.init();new Gtk.Window({title:"programa",maximized:true}).present();new GLib.MainLoop(null,false).run()' >/dev/null 2>&1 & G=$!
espera "tapado se congela" 'skene._visto==="0"'; sleep .5; es "el motor duerme" "$([ "$(quietos)" -gt 0 ] && echo si)" si
"$SKENE" pon "$UNA" >/dev/null; sleep 5; es "cambia tapado y vuelve a dormir" "$([ "$(quietos)" -gt 0 ] && echo si)" si
kill $G; espera "vuelve a verse" 'skene._visto==="1"'; sleep 1; foto vuelta; es "con el fondo nuevo" "$(distintas vuelta despues)" si
# El reloj de 3299228616, en rojo: en vivo tras un relevo, y al irse y volver.
pide() { python3 -c "
import os, socket, sys
s = socket.socket(socket.AF_UNIX); s.connect(os.environ['XDG_RUNTIME_DIR'] + '/skene.sock')
s.sendall(sys.argv[1].encode() + b'\n'); r = s.recv(200).decode().strip()
r == 'bien' or print('MAL  ', r)" "$1"; }
rojo() { python3 -c "
from PIL import Image
im = Image.open('$DIR/$1.png').convert('RGB').crop((0, 60, 1920, 700)).resize((960, 320))
print('si' if sum(r > 180 and g < 60 and b < 60 for r, g, b in im.getdata()) > 150 else 'no')"; }
if [ "$UNA" = 3299228616 ]; then
    es "el reloj no es rojo" "$(rojo vuelta)" no
    pide "cambia $UNA clockcolor \"1 0 0\""; sleep 2.5; foto rojo; es "un ajuste llega tras el relevo" "$(rojo rojo)" si
    "$SKENE" pon "$OTRA" >/dev/null; sleep 4; "$SKENE" pon "$UNA" >/dev/null; sleep 8; foto rojo2; es "y se conserva al volver" "$(rojo rojo2)" si
fi
if [ -d "$HOME/snap/steam/common/.local/share/Steam/steamapps/workshop/content/431960/$TUMBA" ]; then
    "$SKENE" pon "$TUMBA" >/dev/null
    for _ in $(seq 150); do [ -s "$DIR/estado/skene/caidos" ] && break; sleep .1; done; sleep 3
    es "anota al que lo tumbó" "$(cat "$DIR/estado/skene/caidos")" "$TUMBA"
    espera "sin aviso de error" '!global.get_window_actors().some(a=>a.meta_window.title==="Error")'
    espera "vuelve el anterior" 'skene._asomado&&skene._ventana'
    es "y queda guardado" "$(cat "$DIR/estado/skene/fondo")" "$UNA"
fi
"$SKENE" quita >/dev/null; kill $S; grep -E 'JS ERROR' "$DIR/shell.log" | head -3
[ $mal = 0 ] && echo "Mismo OK" || echo "Mismo MAL"
