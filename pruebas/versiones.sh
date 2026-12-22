# En cualquier GNOME (45 a 51): una escena de mentira por X11 y un video de verdad.
# Antes: ESCENA=<orden que abre la ventana X11>; el servicio debe tener el fondo $VIDEO.
. "$(dirname "$0")/teclado.sh"
cuenta() { ver "(async()=>{const W=await import('resource:///org/gnome/shell/ui/workspace.js');const ws=global.workspace_manager.get_active_workspace();return {mia:!!skene._ventana,titulo:skene._ventana?.get_title(),opacidad:skene._ventana?.get_compositor_private()?.opacity,copias:[...skene._copias].map(c=>c.opacity),alttab:global.display.get_tab_list(0,ws).map(w=>w.get_title()),apps:Shell.AppSystem.get_default().get_running().map(a=>a.get_name()),actividades:ws.list_windows().filter(w=>W.Workspace.prototype._isOverviewWindow.call({},w)&&w.get_window_type()!==1).map(w=>w.get_title()),visto:skene._visto,barra:!Main.layoutManager.primaryMonitor.inFullscreen}})()"; }
echo "extension: $(ver 'const_=>0' >/dev/null; ver 'Main.extensionManager.lookup("skene@ymid").state+" "+Main.extensionManager.lookup("skene@ymid").error')"
ver 'Main.overview.hide()' >/dev/null; sleep 1
"$SKENE" servicio 2>"$DIR/serv.log" & S=$!; sleep 1
$ESCENA >/dev/null 2>&1 & E=$!; sleep 3.5
echo "escena: $(cuenta)"; foto v1
ver 'void (globalThis._cuenta=0,globalThis._o=skene._raton._contar,skene._raton._contar=function(x,y){_cuenta++;return _o.call(this,x,y)},globalThis._r=(Clutter.get_default_backend?.()??global.stage.context.get_backend()).get_default_seat().create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE))' >/dev/null
for i in 1 2 3 4 5 6; do ver "_r.notify_absolute_motion(GLib.get_monotonic_time(),$((i*100)),$((i*60)))" >/dev/null; sleep 0.1; done
echo "raton: $(ver '[_cuenta,global.get_pointer().slice(0,2),!!skene._raton._conexion]')"
xterm -T encima -geometry 60x20 >/dev/null 2>&1 & X=$!; sleep 1.5
ver 'global.display.get_tab_list(0,null)[0]?.maximize(3)' >/dev/null; sleep 1.5
echo "tapada: $(cuenta)"
ver 'Main.overview.show()' >/dev/null; sleep 1.5; echo "actividades: $(ver 'skene._visto')"; foto v2
ver 'Main.overview.hide()' >/dev/null; kill $X $E; sleep 1.5
echo "se fue: $(cuenta)"
if [ -n "${VIDEO:-}" ]; then
    atajo 2.5; echo "carrusel: $(hay)"; tecla "'Right'"; tecla "'Right'"; sleep 1.5; foto v3; echo "dos a la derecha: $(hay)"
    tecla "'Escape'"; sleep 0.4; "$SKENE" pon "$VIDEO"; sleep 5
    echo "video: $("$SKENE" estado) $(cuenta)"; foto v4; sleep 0.7; foto v5; "$SKENE" quita; sleep 1
    cp "$XDG_DATA_HOME/skene/motor.log" "$DIR/" 2>/dev/null
fi
kill $S
ver 'Main.extensionManager.disableExtension("skene@ymid")' >/dev/null; sleep 0.4
echo "apagada: $(ver 'Main.extensionManager.lookup("skene@ymid").state+" "+Main.extensionManager.lookup("skene@ymid").error')"
