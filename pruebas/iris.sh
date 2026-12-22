# Con pruebas/aislado.sh, sin elegir ni cambiar ningún fondo.
set -eu
. "$(dirname "$0")/teclado.sh"
mkdir -p "$DIR/estado/skene" "$DIR/iris"
# Dos imágenes pequeñas para que la prueba no dependa de la biblioteca de Steam.
for nombre in alfa beta; do
    ver "foto('$DIR/iris/$nombre.png')" >/dev/null
done
printf %s "$DIR/iris" > "$DIR/estado/skene/imagenes"
"$SKENE" servicio 2>"$DIR/iris.log" & S=$!
trap 'kill "$S" 2>/dev/null || true' EXIT
# Reabrir sobre el segundo fondo tampoco debe disparar el lanzamiento.
for clave in picture-uri picture-uri-dark; do
    gsettings set org.gnome.desktop.background "$clave" "file://$DIR/iris/beta.png"
done
C=skene._carrusel
I=skene._carrusel._iris
comprobar() {
    local respuesta
    respuesta=$(ver "Boolean($1)")
    if [[ $respuesta != "('true',)" ]]; then
        echo "FALLO $1 -> $respuesta" >&2
        exit 1
    fi
}
ver 'Main.overview.hide()' >/dev/null
sleep .6
tecla "'Super_L','Shift_L','w'"
sleep .28
comprobar "$I && $I._t < .83 && $I._giro < 0"
sleep .6
comprobar "$I && $I._total === $C._items.length && $I._total > 1"
comprobar "$I._t >= .83 && $I._giro < 0 && $I._foco === 1"
tecla "'Home'"
tecla "'Right'"
comprobar "$I._foco === 1 && $C._indice === 1 && $I._giro > 0 && $I._sentido === 1"
tecla "'Left'"
comprobar "$I._foco === 0 && $I._sentido === -1"
ver "globalThis._giro = $I._giro" >/dev/null
tecla "'Left'"
escribe zzzq
tecla "'BackSpace'"
comprobar "$I._giro === _giro && $I._total > 1 && $I._foco === 0 && !$C._buscador"
tecla "'F2'"
comprobar "$I.ampliado"
ver "globalThis._p = (Clutter.get_default_backend?.()??global.stage.context.get_backend()).get_default_seat().create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE)" >/dev/null
mover() {
    ver "(a=>{const [x,y]=a.get_transformed_position(),[w,h]=a.get_transformed_size();_p.notify_absolute_motion(GLib.get_monotonic_time(),x+w/2+$2,y+h/2)})($1)" >/dev/null
    sleep .12
}
pulsar() {
    ver "_p.notify_button(GLib.get_monotonic_time(),1,$1)" >/dev/null
    sleep .12
}
# Con las opciones abiertas, las flechas son de ellas.
tecla "'Right'"
comprobar "$I._giro < 0 && $I._foco === 0"
mover "$I._tocar" 0
pulsar 1
mover "$I._tocar" 100
comprobar "$I._x > 40"
pulsar 0
comprobar "$I._giro > 0 && $I.ampliado"
gsettings set org.gnome.desktop.interface enable-animations false
sleep .3
comprobar "!$I._reloj"
gsettings set org.gnome.desktop.interface enable-animations true
sleep .3
comprobar "$I._reloj"
tecla "'Escape'"
comprobar "!$I.ampliado"
sleep .5
mover "$C._tarjetas.get(1)" 0
pulsar 1
pulsar 0
comprobar "$I._foco === 1 && $I._giro > _giro"
ver "globalThis._giro = $I._giro" >/dev/null
ver "_p.notify_discrete_scroll(GLib.get_monotonic_time(),Clutter.ScrollDirection.UP,Clutter.ScrollSource.WHEEL)" >/dev/null
sleep .2
comprobar "$I._foco === 0 && $I._giro > _giro && $I._sentido === -1"
escribe zzzq
ver "globalThis._idIris = $I._reloj" >/dev/null
tecla "'Escape'"
comprobar "!$I && !GLib.MainContext.default().find_source_by_id(_idIris)"
atajo .2
comprobar "$I && $I._t < .83 && $I._giro < 0"
tecla "'Escape'"
echo 'Iris OK'
