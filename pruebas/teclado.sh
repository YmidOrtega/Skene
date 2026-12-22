# Un teclado virtual y lo que muestra el carrusel; lo usan los recorridos.
tecla() { ver "(()=>{globalThis._t??=(Clutter.get_default_backend?.()??global.stage.context.get_backend()).get_default_seat().create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);const k=[$1].map(n=>Clutter['KEY_'+n]);k.forEach(x=>_t.notify_keyval(GLib.get_monotonic_time(),x,1));k.reverse().forEach(x=>_t.notify_keyval(GLib.get_monotonic_time(),x,0))})()" >/dev/null; sleep 0.12; }
escribe() { for l in $(echo "$1" | sed 's/./& /g'); do tecla "'$l'"; done; }
atajo() { tecla "'Super_L','Shift_L','w'"; sleep "${1:-1}"; }
hay() { ver "(c=>({abierto:!!c._capa,n:c._items?.length,titulo:c._capa&&c._letrero.text,indice:c._indice,previa:c._capa&&c._previa.opacity,tarjetas:c._tarjetas?.size}))(skene._carrusel)"; }
foto() { ver "foto('$DIR/$1.png')" >/dev/null; }
papel() { gsettings get org.gnome.desktop.background picture-uri | sed 's|.*/||'; }

# Para pruebas que necesitan un fondo concreto, aunque cambie el orden de la biblioteca.
enfocar() {
    local respuesta
    respuesta=$(ver "(c=>{const i=c._items.findIndex(t=>t.titulo.toLowerCase().includes('$1'));if(i<0)return false;c._enfocar(i);return true})(skene._carrusel)")
    [[ $respuesta == "('true',)" ]] || { echo "Falta el fondo de prueba $1" >&2; exit 1; }
}
