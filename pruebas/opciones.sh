# Lo que se ajusta desde Iris, con ratón y teclado. FONDO=<un animado con sonido>
. "$(dirname "$0")/teclado.sh"
FONDO=${FONDO:-827961360}
mal=0
I=skene._carrusel._iris
espera() { local r; for _ in $(seq 30); do r=$(ver "Boolean($2)"); [[ $r == "('true',)" ]] && { echo "bien  $1"; return; }; sleep .1; done; echo "MAL   $1 -> $r"; mal=1; }
dice() { local r; for _ in $(seq 30); do r=$("$SKENE" "$2" 2>&1); [[ $r == *"$3"* ]] && { echo "bien  $1"; return; }; sleep .1; done; echo "MAL   $1 -> $r"; mal=1; }
nivel() { timeout 1 pw-record -P '{ stream.capture.sink=true }' --target parlantes --format s16 "$DIR/n.wav" 2>/dev/null; python3 -c "
import array;d=array.array('h',open('$DIR/n.wav','rb').read()[4000:][:160000]);print(max(map(abs,d)) if d else 0)"; }
motor() { ver 'skene._ventana?.get_id()'; }
ver 'void (globalThis._p=(Clutter.get_default_backend?.()??global.stage.context.get_backend()).get_default_seat().create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE), globalThis.boton=t=>{const v=a=>[a,...a.get_children().flatMap(v)];return v(skene._carrusel._capa).find(a=>a.constructor.name.includes("Button")&&a.accessible_name?.startsWith(t))})' >/dev/null
# Dos veces: en GNOME 51 el primer movimiento llega con la altura en cero.
clic() { for _ in 1 2; do ver "(a=>{const [x,y]=a.get_transformed_position(),[w,h]=a.get_transformed_size();_p.notify_absolute_motion(GLib.get_monotonic_time(),x+w/2,y+h/2)})($1)" >/dev/null; sleep .1; done; for e in 1 0; do ver "_p.notify_button(GLib.get_monotonic_time(),1,$e)" >/dev/null; sleep .08; done; }

ver 'Main.overview.hide()' >/dev/null
"$SKENE" servicio 2>"$DIR/serv.log" & S=$!
sleep .8; "$SKENE" pon "$FONDO"; espera "el fondo llega" 'skene._ventana'; sleep 2.5
m=$(motor); echo "suena: $(nivel)"
atajo .8; espera "abre normal, sin opciones" "$I && !$I.ampliado && skene._carrusel._items.length"
espera "se ven Ajustes y el parlante" 'boton("Ajustes")?.mapped && boton("Silenciar")?.mapped'; foto o1
clic 'boton("Silenciar")'; espera "el parlante queda tachado" 'boton("Devolver")'
n=$(nivel); echo "en silencio: $n"; [ "$n" = 0 ] || mal=1
clic 'boton("Devolver")'; espera "vuelve" 'boton("Silenciar")'; n=$(nivel); echo "de vuelta: $n"; [ "$n" -gt 0 ] || mal=1
tecla "'m'"; espera "la M calla" 'boton("Devolver")'; tecla "'m'"; espera "la M devuelve" 'boton("Silenciar")'
[ "$m" = "$(motor)" ] && echo "bien  el fondo no se reabrió" || { echo "MAL   se reabrió"; mal=1; }
clic "$I._tocar"; espera "clic en Iris abre las opciones" "$I.ampliado && boton('Nunca, elegido')"; sleep .4; foto o2
clic 'boton("1 hora")'; dice "cada hora" rota 1h; espera "queda marcado" 'boton("1 hora, elegido") && !boton("Nunca, elegido")'
clic 'boton("Nunca")'; dice "nunca" rota "no rota"
"$SKENE" rota 2h pjsk; tecla "'Escape'"; espera "Esc vuelve al carrusel" "$I && !$I.ampliado"
clic 'boton("Ajustes")'; espera "un plazo de la terminal tiene botón" "$I.ampliado && boton('2h, elegido')"; foto o3
clic 'boton("30 min")'; dice "conserva las palabras" rota "30m pjsk"; "$SKENE" rota no
clic 'boton("Silencio")'; espera "silencio" 'boton("Silencio, elegido")'; clic 'boton("Con sonido")'; espera "con sonido" 'boton("Con sonido, elegido")'
clic 'boton("Pausar")'; dice "pausa" estado "en pausa"; espera "ofrece seguir" 'boton("Seguir")'
clic 'boton("Seguir")'; espera "ofrece pausar" 'boton("Pausar")'
tecla "'Down'"; tecla "'Right'"; tecla "'Right'"; espera "las flechas recorren" 'skene._carrusel._capa.contains(global.stage.get_key_focus()) && global.stage.get_key_focus().accessible_name'
echo "foco en: $(ver 'global.stage.get_key_focus()?.accessible_name')"
tecla "'Return'"; sleep .5; echo "Enter eligió: $("$SKENE" rota)"; "$SKENE" rota no
clic 'boton("Otro al azar")'; espera "otro cierra el carrusel" '!skene._carrusel._capa'; sleep 1; e=$("$SKENE" estado); [[ $e == $FONDO* ]] && { echo "MAL   otro"; mal=1; } || echo "bien  otro: $e"
atajo .8; clic 'boton("Ajustes")'; sleep .3; clic 'boton("Carpeta")'; for _ in $(seq 60); do ver 'global.display.get_tab_list(0,null).map(w=>w.title)' | grep -q Skene && break; sleep .1; done
espera "abre la ventana de ajustes" 'global.display.get_tab_list(0,null).some(w=>w.title==="Skene") && !skene._carrusel._capa'
"$SKENE" quita; kill $S; [ $mal = 0 ] && echo "Opciones OK" || echo "Opciones MAL"
