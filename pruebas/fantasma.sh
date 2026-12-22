# Cambiar de fondo a toda prisa no debe dejar ningún motor vivo atrás.
nuestros() { for p in $(pgrep -u "$UID" .); do tr '\0' '\n' <"/proc/$p/environ" 2>/dev/null | grep -qx "SKENE_CAJA=$DIR/datos/skene" && echo "$p"; done; }
ver 'Main.overview.hide()' >/dev/null
"$SKENE" servicio 2>"$DIR/serv.log" & S=$!
sleep 1
total=0
"$SKENE" pon 3031680243 >/dev/null; sleep 2; "$SKENE" quita # estrena el motor
for _ in $(seq "${VECES:-40}"); do
    "$SKENE" pon 827961360 >/dev/null & "$SKENE" quita & "$SKENE" pon 3031680243 >/dev/null & "$SKENE" quita & wait %2 %3 %4 %5 2>/dev/null
    "$SKENE" quita; sleep .15
    n=$(nuestros | wc -l); [ "$n" -gt 0 ] && total=$((total + 1))
    for p in $(nuestros); do kill -9 "$p" 2>/dev/null; done
done
echo "fantasmas: $total de ${VECES:-40} -> $([ $total = 0 ] && echo bien || echo MAL)"
kill $S
