# Wallpapi con los animados dentro, manejado con un teclado virtual.
# Antes: copiar wallpapi@shalnark a <carpeta>/datos/gnome-shell/extensions,
# EXTRA=", 'wallpapi@shalnark'" y su `folder` en AJUSTES.
W='Main.extensionManager.lookup("wallpapi@shalnark").stateObj'
tecla() { ver "(()=>{globalThis._t??=Clutter.get_default_backend().get_default_seat().create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);const k=[$1].map(n=>Clutter['KEY_'+n]);k.forEach(x=>_t.notify_keyval(GLib.get_monotonic_time(),x,1));k.reverse().forEach(x=>_t.notify_keyval(GLib.get_monotonic_time(),x,0))})()" >/dev/null; sleep 0.12; }
escribe() { for l in $(echo "$1" | sed 's/./& /g'); do tecla "'$l'"; done; }
hay() { ver "(w=>({abierto:!!w._overlay,n:w._items.length,foco:skene._carrusel._letrero?.text,busca:skene._carrusel._buscador?.text,copias:[...skene._copias].map(c=>c.opacity)}))($W)"; }
foto() { ver "foto(GLib.getenv('DIR')+'/$1.png')" >/dev/null; }
papel() { grep -E '^picture-uri' "$XDG_CONFIG_HOME/glib-2.0/settings/keyfile" | tr '\n' ' '; }
ver 'Main.overview.hide()' >/dev/null
"$SKENE" servicio 2>"$DIR/serv.log" & S=$!
sleep 1
tecla "'Super_L','Shift_L','w'"; sleep 1.5; echo "abre: $(hay)"; foto c1
escribe frieren; sleep 0.6; echo "frieren: $(hay)"; foto c2
tecla "'Escape'"; echo "Esc borra: $(hay)"
escribe zzzq; echo "nada: $(hay)"; foto c3; tecla "'Return'"; echo "Enter sin nada: $(hay)"
for _ in 1 2 3 4; do tecla "'BackSpace'"; done; echo "borrado: $(hay)"
escribe frieren; tecla "'Return'"; sleep 0.3; echo "Enter: $(hay)"
for _ in $(seq 50); do ver '!!skene?._ventana' | grep -q true && break; sleep 0.25; done; sleep 2.5
echo "puesto: $("$SKENE" estado) | $(hay) | $(papel)"; foto c4
tecla "'Super_L','Shift_L','w'"; sleep 1; echo "reabre en el actual: $(hay)"
tecla "'Escape'"; tecla "'Super_L','Shift_L','w'"; sleep 0.8; escribe wallhaven; sleep 0.8; echo "asomado a imagen: $(hay)"; foto c5
tecla "'Escape'"; tecla "'Escape'"; sleep 0.6; echo "arrepentido: $(hay) | $("$SKENE" estado) | $(papel)"
tecla "'Super_L','Shift_L','w'"; sleep 0.8; escribe wallhaven; tecla "'Return'"; sleep 1.5; echo "imagen elegida: $(hay) | $("$SKENE" estado) | $(papel)"; foto c6
kill $S; sleep 0.3; tecla "'Super_L','Shift_L','w'"; sleep 0.8; echo "sin servicio: $(hay)"
ver 'Main.extensionManager.disableExtension("skene@ymid")' >/dev/null; sleep 0.4
echo "sin Skene: $(ver "(w=>({abierto:!!w._overlay,propios:Object.keys(w).filter(k=>typeof w[k]==='function')}))($W)")"
tecla "'Super_L','Shift_L','w'"; sleep 0.8; echo "Wallpapi sola: $(ver "$W._items.length")"
