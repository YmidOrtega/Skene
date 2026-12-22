# El motor se queda mudo antes de abrir su ventana: Skene debe reabrirlo solo.
ventana() { for _ in $(seq "$1"); do ver '!!skene?._ventana' | grep -q true && { echo sí; return; }; sleep 0.25; done; echo no; }
callar() { for _ in $(seq 100); do for p in $(pgrep "$1"); do tr '\0' '\n' <"/proc/$p/environ" 2>/dev/null | grep -qx "SKENE_CAJA=$DIR/datos/skene" && kill -STOP "$p" && return; done; sleep 0.02; done; }
ver 'Main.overview.hide()' >/dev/null; "$SKENE" servicio & S=$!; sleep 1
for v in 3643143272 899497344; do
  "$SKENE" pon $v >/dev/null & [ $v = 899497344 ] && callar gjs || callar wallpaper64
  sleep 2; echo "$v callado: $("$SKENE" estado), ventana $(ventana 1)"
  echo "$v tras la espera: ventana $(ventana 60)"; sleep 1.5; echo "$v al final: $("$SKENE" estado)"; "$SKENE" quita; sleep 0.5
done
kill $S
