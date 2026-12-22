# El carrusel de punta a punta. IMAGENES=<carpeta> con al menos dos imágenes.
. "$(dirname "$0")/teclado.sh"
mkdir -p "$DIR/estado/skene"; echo -n "$IMAGENES" > "$DIR/estado/skene/imagenes"
ver 'Main.overview.hide()' >/dev/null
"$SKENE" servicio 2>"$DIR/serv.log" & S=$!
sleep 1
atajo 1.5; echo "abre: $(hay)"; foto c1
for _ in 1 2 3 4 5; do tecla "'Right'"; done; sleep 0.8; echo "cinco a la derecha: $(hay)"; foto c2
tecla "'End'"; sleep 0.6; echo "al final: $(hay)"; tecla "'Home'"; sleep 0.6; echo "al principio: $(hay)"
escribe zzzq; echo "sin filtrar: $(hay)"
enfocar frieren; sleep 0.6; echo "frieren: $(hay)"; foto c3
tecla "'Return'"; sleep 0.3; echo "Enter: $(hay)"
for _ in $(seq 50); do "$SKENE" estado | grep -q 'a la vista' && break; sleep 0.25; done; sleep 1.5
echo "puesto: $("$SKENE" estado)"; foto c4
atajo; echo "reabre en el actual: $(hay)"; antes=$(papel)
tecla "'Home'"; sleep 1; echo "asomado a imagen: $(hay)"; foto c5
tecla "'Escape'"; sleep 0.5; echo "arrepentido: $(hay) $("$SKENE" estado), imagen igual: $([ "$antes" = "$(papel)" ] && echo si || echo NO)"
atajo; tecla "'Home'"; tecla "'Return'"; sleep 1.5; echo "imagen elegida: $(hay) $("$SKENE" estado) $(papel)"; foto c6
"$SKENE" atajo '<Super>F9'; sleep 0.6; tecla "'Super_L','F9'"; sleep 0.6; echo "otro atajo: $(hay)"; tecla "'Escape'"
kill $S; sleep 0.3; tecla "'Super_L','F9'"; sleep 0.8; echo "sin servicio: $(hay)"; tecla "'Escape'"
ver 'Main.extensionManager.disableExtension("skene@ymid")' >/dev/null; sleep 0.4
echo "apagada: $(ver 'global.stage.get_children().length>0')"
