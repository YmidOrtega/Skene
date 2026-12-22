# El recorrido entero, con el motor de verdad.
echo "pantalla X: $DISPLAY"
ver 'Main.overview.hide()' >/dev/null
"$SKENE" servicio 2>"$DIR/serv.log" & S=$!
sleep 0.4
ver 'foto(GLib.getenv("DIR")+"/0-antes.png")'
"$SKENE" pon 3643143272
for _ in $(seq 60); do ver '!!skene?._ventana' | grep -q true && break; sleep 0.25; done
sleep 3
echo "barra a la vista: $(ver 'Main.layoutManager.panelBox.visible')  Caffeine vería pantalla completa: $(ver 'global.display.get_monitor_in_fullscreen(0)')  ventanas ajenas: $(ver 'global.get_window_actors().filter(a=>!a.meta_window.is_override_redirect()).length-1')"
echo "adoptada: $(ver '({tipo:skene._ventana.get_window_type(),opacidad:skene._ventana.get_compositor_private().opacity,foco:global.display.focus_window?.title??null,rect:(r=>[r.x,r.y,r.width,r.height])(skene._ventana.get_frame_rect()),taskbar:skene._ventana.skip_taskbar,copias:[...skene._copias].map(c=>[c.opacity,c.width,c.height,c.mapped]),alttab:global.display.get_tab_list(0,null).map(w=>w.title),apps:Shell.AppSystem.get_default().get_running().map(a=>a.id)})')"
ver 'foto(GLib.getenv("DIR")+"/1-fondo.png")'; sleep 1; ver 'foto(GLib.getenv("DIR")+"/2-fondo.png")'
echo "estado: $("$SKENE" estado)"
ver 'Main.overview.show()' >/dev/null; sleep 1.5; ver 'foto(GLib.getenv("DIR")+"/3-actividades.png")'; ver 'Main.overview.hide()' >/dev/null; sleep 1
gnome-text-editor --standalone >/dev/null 2>&1 & T=$!
for _ in $(seq 40); do ver 'global.display.get_tab_list(0,null).length' | grep -q "'1'" && break; sleep 0.25; done; sleep 1.5
echo "ventana normal delante: $("$SKENE" estado)"; ver 'foto(GLib.getenv("DIR")+"/4-ventana.png")'
ver 'global.display.get_tab_list(0,null)[0].maximize()' >/dev/null; sleep 1; echo "maximizada: $("$SKENE" estado)"
ver 'global.display.get_tab_list(0,null)[0].unmaximize()' >/dev/null; sleep 1; echo "restaurada: $("$SKENE" estado)"
ver 'global.display.get_tab_list(0,null)[0].make_fullscreen()' >/dev/null; sleep 1; echo "pantalla completa: $("$SKENE" estado) barra: $(ver 'Main.layoutManager.panelBox.visible')"
kill $T; sleep 1.2; echo "cerrada: $("$SKENE" estado)  foco: $(ver 'global.display.focus_window?.title??null')"
"$SKENE" pon "First snow"; sleep 5; ver 'foto(GLib.getenv("DIR")+"/5-cambio.png")'
echo "tras cambiar: $("$SKENE" estado) copias $(ver '[...skene._copias].map(c=>c.opacity)')"
ver 'Main.extensionManager.disableExtension("skene@ymid")' >/dev/null; sleep 0.7; echo "sin extensión no abre: $("$SKENE" pon 3643143272 2>&1 | cut -c1-60)"; echo "extensión apagada: $(ver 'global.get_window_actors().map(a=>[a.meta_window.title,a.meta_window.get_window_type(),a.opacity])')"
ver 'Main.extensionManager.enableExtension("skene@ymid")' >/dev/null; sleep 5; echo "encendida otra vez: $(ver '[!!skene._ventana,[...skene._copias].map(c=>c.opacity)]')"
"$SKENE" quita; sleep 1; ver 'foto(GLib.getenv("DIR")+"/6-quitado.png")'
echo "quitado: $("$SKENE" estado) ventana: $(ver '!!skene._ventana')"
kill $S
