# Personalizar un fondo desde el carrusel. Necesita la escena 3270985838, que trae
# un interruptor «blackwhite»: en gris no queda saturación.
. "$(dirname "$0")/teclado.sh"
FONDO=3270985838
mal=0
T='skene._carrusel._taller'
espera() { local r; for _ in $(seq 40); do r=$(ver "Boolean($2)"); [[ $r == "('true',)" ]] && { echo "bien  $1"; return; }; sleep .1; done; echo "MAL   $1 -> $r"; mal=1; }
color() { foto "$1"; python3 -c "
from PIL import Image,ImageStat
im=Image.open('$DIR/$1.png').convert('HSV');w,h=im.size
print(round(ImageStat.Stat(im.crop((0,h//5,w//2,h*4//5))).mean[1]))"; }
gris() { local n; for _ in $(seq 12); do n=$(color c); [ $((n < 8)) = "$2" ] && { echo "bien  $1 ($n)"; return; }; sleep .2; done; echo "MAL   $1 ($n)"; mal=1; }
fila() { echo "$T._filas.find(f=>f.dato.clave==='$1')"; }
guardado() { cat "$XDG_STATE_HOME/skene/ajustes/$FONDO" 2>/dev/null; }
dice() { for _ in $(seq 20); do [[ $(guardado) == "$2" ]] && { echo "bien  $1"; return; }; sleep .1; done; echo "MAL   $1 -> $(guardado)"; mal=1; }

ver 'Main.overview.hide()' >/dev/null
"$SKENE" servicio 2>"$DIR/serv.log" & S=$!
sleep .8; "$SKENE" pon $FONDO; espera "el fondo llega" 'skene._asomado'; sleep 2
atajo .8; espera "ofrece personalizar" 'skene._carrusel._pildora.visible'; foto t0
tecla "'e'"; espera "se abre con los ajustes" "$T?._filas.length>5"; sleep .5; foto t1
gris "a color" 0
espera "el foco está en el panel" "$T._panel.contains(global.stage.get_key_focus())"
ver "$(fila blackwhite).actor.grab_key_focus()" >/dev/null; sleep .2; tecla "'Right'"
gris "en vivo pasa a gris" 1; dice "se guarda" '{"blackwhite":true}'; foto t2
tecla "'Delete'"; gris "Supr devuelve el color" 0; dice "y no guarda nada" ''
ver "$(fila dresscolor).actor.get_first_child().grab_key_focus()" >/dev/null; tecla "'Return'"; for _ in 1 2 3; do tecla "'Down'"; done
for _ in $(seq 20); do tecla "'Right'"; done; dice "el color se mezcla con flechas" '{"dresscolor":"0.2 0.2 0.2"}'; foto t3
tecla "'Escape'"; espera "Esc vuelve al carrusel" "skene._carrusel._capa && !$T"
tecla "'e'"; espera "recuerda el color" "$(fila dresscolor)?.valor==='0.2 0.2 0.2'"
ver "$T._restaurar()" >/dev/null; dice "vuelve a lo del autor" ''
tecla "'Escape'"; tecla "'Escape'"; espera "Esc cierra" '!skene._carrusel._capa'
"$SKENE" quita; kill $S
grep -aE 'JS ERROR|skene.*(TypeError|ReferenceError)' "$DIR"/*.log | head -5
[ $mal = 0 ] && echo "Taller OK" || echo "Taller MAL"
