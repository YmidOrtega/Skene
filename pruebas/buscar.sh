# De «Buscar más» al fondo recién bajado, con una biblioteca y un Steam de mentira.
. "$(dirname "$0")/teclado.sh"
mal=0
C=skene._carrusel
espera() { local r; for _ in $(seq 40); do r=$(ver "Boolean($2)"); [[ $r == "('true',)" ]] && { echo "bien  $1"; return; }; sleep .1; done; echo "MAL   $1 -> $r"; mal=1; }
steam=$DIR/casa/.local/share/Steam/steamapps
rm -rf "$DIR/casa" "$DIR/pedido"
mkdir -p "$steam/common/wallpaper_engine" "$XDG_DATA_HOME/applications"; touch "$steam/common/wallpaper_engine/wallpaper64.exe"
baja() {
    mkdir -p "$steam/workshop/content/431960/$1"; cd "$steam/workshop/content/431960/$1" || exit
    python3 -c "from PIL import Image; Image.new('RGB',(320,180),(90,20,60)).save('v.png')"
    echo "{\"title\":\"$2\",\"type\":\"scene\",\"file\":\"scene.json\",\"preview\":\"v.png\"}" > project.json; touch scene.json scene.pkg; cd - >/dev/null
}
baja 1 Ámbar; baja 2 Delta; baja 4 Zafiro
printf '#!/bin/sh\necho "$1" > "%s/pedido"\n' "$DIR" > "$DIR/steam"; chmod +x "$DIR/steam"
printf '[Desktop Entry]\nType=Application\nName=Steam\nExec=%s/steam %%u\nMimeType=x-scheme-handler/steam;\n' "$DIR" > "$XDG_DATA_HOME/applications/mentira.desktop"
printf '[Default Applications]\nx-scheme-handler/steam=mentira.desktop\n' > "$XDG_CONFIG_HOME/mimeapps.list"

ver 'Main.overview.hide()' >/dev/null
HOME=$DIR/casa "$SKENE" servicio 2>"$DIR/serv.log" & S=$!
sleep .8; atajo .8; espera "se ven los que hay" "$C._items.filter(t=>t.id).length===3"
espera "abre donde siempre" "$C._indice===$C._items.findIndex(t=>t.ruta===$C._imagenPuesta()) || $C._indice===0"; foto b0
ver "(c=>{const v=a=>[a,...a.get_children().flatMap(v)];v(c._capa).find(a=>a.accessible_name==='Buscar más').emit('clicked',1)})($C)" >/dev/null
espera "se quita de en medio" "!$C._capa"
for _ in $(seq 30); do [ -s "$DIR/pedido" ] && break; sleep .1; done
[ "$(cat "$DIR/pedido" 2>/dev/null)" = steam://url/SteamWorkshopPage/431960 ] && echo "bien  Steam recibe el Workshop" || { echo "MAL   Steam recibe: $(cat "$DIR/pedido" 2>/dev/null)"; mal=1; }
baja 3 Nuevo; sleep .5; atajo .8
espera "se detiene en el recién bajado" "$C._items[$C._indice]?.titulo==='Nuevo'"; sleep .4; foto b1
tecla "'Escape'"; sleep .4; atajo .8; espera "solo la primera vez" "$C._items[$C._indice]?.titulo!=='Nuevo'"
tecla "'Escape'"; kill $S
[ $mal = 0 ] && echo "Buscar OK" || echo "Buscar MAL"
