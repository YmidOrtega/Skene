# Un video de punta a punta: vueltas, pausa sin prisa al volver, y cambio a escena.
# El nuestro entre todos los gjs de GNOME: el que lleva el nombre de la ventana.
video() { for p in $(pgrep -x gjs); do tr '\0' '\n' < /proc/$p/cmdline | grep -qx skene-fondo && echo $p; done | tail -1; }
# Compara el centro, lejos del reloj: que diga «a la vista» no prueba que se mueva.
mueve() { ver "foto('$DIR/a.png')" >/dev/null; sleep 0.7; ver "foto('$DIR/b.png')" >/dev/null; python3 -c "
from PIL import Image,ImageChops,ImageStat
a,b=[Image.open('$DIR/'+f+'.png').convert('L').crop((200,200,1720,1000)) for f in 'ab']
print('se mueve' if ImageStat.Stat(ImageChops.difference(a,b)).mean[0]>.05 else 'QUIETO')"; }
cpu() { local p=$(video) a b; a=$(awk '{print $14+$15}' /proc/$p/stat); sleep 2; b=$(awk '{print $14+$15}' /proc/$p/stat); echo "$(( (b-a)/2 ))%"; }
listo() { for _ in $(seq 60); do ver '!!skene?._ventana' | grep -q true && break; sleep 0.1; done; }
foto() { ver "foto(GLib.getenv('DIR')+'/$1.png')" >/dev/null; }
ver 'Main.overview.hide()' >/dev/null
"$SKENE" servicio 2>"$DIR/serv.log" & S=$!
sleep 1; "$SKENE" pon "rem re:zero 2"
T=$(date +%s%N); "$SKENE" pon 3165339302; listo; echo "ventana en $(( ($(date +%s%N)-T)/1000000 )) ms"
sleep 2; foto v1; echo "barra: $(ver 'Main.layoutManager.panelBox.visible') tipo/op/rect: $(ver '(w=>[w.get_window_type(),w.get_compositor_private().opacity,w.get_frame_rect().width,w.get_frame_rect().height])(skene._ventana)') copias $(ver '[...skene._copias].map(c=>[c.opacity,c.width,c.height])') foco $(ver 'global.display.focus_window?.title??null') alttab $(ver 'global.display.get_tab_list(0,null).length')"
echo "a la vista: CPU $(cpu) $(mueve)"
gnome-text-editor --standalone >/dev/null 2>&1 & E=$!
for _ in $(seq 40); do ver 'global.display.get_tab_list(0,null).length' | grep -q "'1'" && break; sleep 0.25; done
ver 'global.display.get_tab_list(0,null)[0].maximize()' >/dev/null; sleep 1.5
echo "tapado: $("$SKENE" estado) CPU $(cpu)"; sleep 6
kill $E; sleep 1; echo "destapado: $("$SKENE" estado) CPU $(cpu)"; foto v2; sleep 0.5; foto v3
"$SKENE" pausa; sleep 0.5; echo "pausa: CPU $(cpu) $(mueve)"; foto v4; sleep 1; foto v5; "$SKENE" sigue
P=$(video); sleep 9; echo "tras más de una vuelta: mismo proceso $([ "$P" = "$(video)" ] && echo sí || echo NO)"; foto v6
echo "ve de tu casa: $(ls /proc/$P/root$HOME/ 2>&1 | tr '\n' ' ') red: $(tail -n +3 /proc/$P/net/dev | cut -d: -f1 | xargs) x11: $(ls /proc/$P/root/tmp | xargs)"
for m in no si; do "$SKENE" sonido $m; for v in 827961360 899497344 2882498661; do "$SKENE" pon $v >/dev/null; sleep 2.6; echo "sonido $m, $v: $(mueve)"; done; done
"$SKENE" pon frieren; sleep 0.3; listo; sleep 3; echo "a escena: $("$SKENE" estado) gjs: $(pgrep -c -x gjs)"; foto v7
"$SKENE" quita; kill $S
