# La pregunta antes de eliminar. Con BORRA=<id> además lo elimina DE VERDAD: cancela
# su suscripción en tu Steam, que debe estar abierto, y borra su carpeta.
. "$(dirname "$0")/teclado.sh"
mal=0
C=skene._carrusel
espera() { local r; for _ in $(seq 60); do r=$(ver "Boolean($2)"); [[ $r == "('true',)" ]] && { echo "bien  $1"; return; }; sleep .1; done; echo "MAL   $1 -> $r"; mal=1; }
ir() { ver "(c=>c._enfocar(c._items.findIndex(t=>t.id==='$1')))($C)" >/dev/null; sleep .3; }
ver 'Main.overview.hide()' >/dev/null
"$SKENE" servicio 2>"$DIR/serv.log" & S=$!
sleep .8; atajo .8; n=$(ver "$C._items.length" | tr -dc 0-9)
ir "${BORRA:-$(ver "$C._items.find(t=>t.id).id" | tr -dc 0-9)}"
espera "ofrece eliminar" "$C._acciones.visible"; foto e0
tecla "'Delete'"; espera "pregunta antes" "$C._pregunta.visible && $C._letrero.text.startsWith('¿Eliminar')"
espera "el foco cae en Conservar" "$C._conservar.has_key_focus()"; sleep .2; foto e1
tecla "'Return'"; espera "Enter conserva" "!$C._pregunta.visible && $C._items.length===$n"
tecla "'Delete'"; tecla "'Delete'"; sleep .3; espera "Supr dos veces no borra" "$C._pregunta.visible && $C._items.length===$n"
tecla "'Escape'"; espera "Esc conserva y no cierra" "$C._capa && !$C._pregunta.visible"
ver "void ($C._items[$C._indice]={...$C._items[$C._indice],id:'1'})" >/dev/null
tecla "'Delete'"; tecla "'Right'"; tecla "'Return'"
espera "si falla, lo dice y no lo saca" "$C._letrero.text.startsWith('ya no tienes') && $C._items.length===$n"
tecla "'Escape'"; sleep .3; atajo .8; ir "${BORRA:-0}"
if [ -n "${BORRA:-}" ]; then
    [ -n "${PUESTO:-}" ] && { "$SKENE" pon "$BORRA"; espera "está puesto" 'skene._asomado'; sleep 1; ver "$C._puesto='$BORRA'" >/dev/null; }
    tecla "'Delete'"; tecla "'Right'"; tecla "'Return'"
    espera "sale del carrusel" "$C._items.length===$((n - 1)) && !$C._items.some(t=>t.id==='$BORRA')"; sleep .5; foto e2
    "$SKENE" lista | grep -q "^$BORRA" && { echo "MAL   sigue en el disco"; mal=1; } || echo "bien  no está en el disco"
    [ -n "${PUESTO:-}" ] && { r=$("$SKENE" estado); [ "$r" = "sin fondo" ] && echo "bien  $r" || { echo "MAL   $r"; mal=1; }; }
fi
tecla "'Escape'"; "$SKENE" quita; kill $S
[ $mal = 0 ] && echo "Eliminar OK" || echo "Eliminar MAL"
