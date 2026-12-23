# Entre un fondo y otro nunca se ve negro ni la imagen de GNOME (aquí, magenta), y
# con Super+D el fondo sigue vivo. FONDOS=<dos escenas y un video de la biblioteca>
. "$(dirname "$0")/teclado.sh"
read -r UNA OTRA VIDEO <<<"${FONDOS:-3299228616 3031680243 1498197700}"
mal=0
# Las fotos llegan cada tanto; esto mira cada cuadro que pinta GNOME.
VIGILA='void (globalThis._ojo&&global.stage.disconnect(_ojo),globalThis._cuadros=0,globalThis._huecos=0,globalThis._ojo=global.stage.connect("after-paint",()=>{_cuadros++;if(skene._tapado&&!skene._fotos.size&&![...skene._copias].some(c=>c.opacity===255&&(c.source||c.content)))_huecos++}))'
espera() { local r; for _ in $(seq 100); do r=$(ver "Boolean($2)"); [[ $r == "('true',)" ]] && { echo "bien  $1"; return; }; sleep .1; done; echo "MAL   $1 -> $r"; mal=1; }
cambia() { # nombre, si se admite magenta, orden...
    local n=$1 fin; shift; rm -f "$DIR"/c-*.png; ver "$VIGILA" >/dev/null; "$@" >/dev/null & fin=$((SECONDS + 6))
    while [ $SECONDS -lt $fin ]; do foto "c-$(date +%s%N)"; done
    python3 - "$DIR" "$n" <<'P' || mal=1
import glob, sys
from PIL import Image, ImageStat
v = []
for f in sorted(glob.glob(sys.argv[1] + '/c-*.png')):
    r, g, b = ImageStat.Stat(Image.open(f).convert('RGB').resize((160, 90), Image.BOX)).mean
    v.append('N' if max(r, g, b) < 2 else 'M' if r > 150 and g < 40 and b > 150 else '.')
s = ''.join(v)
# Desde una imagen se admite la imagen al principio; luego, nunca.
bien = 'N' not in s and 'M' not in (s.lstrip('M') if sys.argv[2].startswith('desde') else s) and '.' in s
print('bien ' if bien else 'MAL  ', sys.argv[2], s); sys.exit(not bien)
P
    espera "ni un hueco en $(ver _cuadros | tr -dc 0-9) cuadros" '_cuadros>20&&_huecos===0'
    espera "suelta el cuadro viejo" 'skene._asomado&&skene._fotos.size===0&&skene._tapado'
}
gsettings set org.gnome.desktop.background picture-options none; gsettings set org.gnome.desktop.background primary-color '#ff00ff'
ver 'Main.overview.hide()' >/dev/null
"$SKENE" servicio 2>"$DIR/serv.log" & S=$!; sleep .8
"$SKENE" pon "$VIDEO" >/dev/null; sleep 3; "$SKENE" quita >/dev/null; sleep 1.5
cambia "desde una imagen" "$SKENE" pon "$VIDEO"
cambia "video a escena" "$SKENE" pon "$UNA"
cambia "escena a escena" "$SKENE" pon "$OTRA"
cambia "escena a video" "$SKENE" pon "$VIDEO"
"$SKENE" quita >/dev/null; espera "al quitarlo vuelve tu imagen" '!skene._tapado&&!skene._ventana&&skene._fotos.size===0'
"$SKENE" pon "$VIDEO" >/dev/null; espera "vuelve el fondo" 'skene._asomado&&skene._ventana'; sleep 4
gjs -c 'imports.gi.versions.Gtk="4.0";const {Gtk,GLib}=imports.gi;Gtk.init();new Gtk.Window({title:"programa",maximized:true}).present();new GLib.MainLoop(null,false).run()' >/dev/null 2>&1 & G=$!
espera "un programa maximizado lo congela" 'skene._visto==="0"'
tecla "'Super_L','d'"; espera "con Super+D vuelve a moverse" 'skene._visto==="1"'
tecla "'Super_L','d'"; espera "y al volver se congela" 'skene._visto==="0"'
kill $G $S; grep -E 'JS ERROR' "$DIR/shell.log" | head -3
[ $mal = 0 ] && echo "Cambio OK" || echo "Cambio MAL"
