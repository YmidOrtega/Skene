# Cambiar de fondo con el escritorio activo no debe activar ningún programa.
# ESCENAS=<dos escenas de la biblioteca>
. "$(dirname "$0")/teclado.sh"
read -r UNA OTRA <<<"${ESCENAS:-3643143272 3031680243}"
mal=0
foco() { ver 'global.display.focus_window?.title??"nadie"'; }
espera() { local r; for _ in $(seq 150); do r=$(ver "Boolean($2)"); [[ $r == "('true',)" ]] && { echo "bien  $1"; return; }; sleep .1; done; echo "MAL   $1 -> $r"; mal=1; }
cambia() {
    ver 'void (globalThis._focos=[])' >/dev/null
    [ -n "$3" ] || "$SKENE" quita >/dev/null
    "$SKENE" pon "$2" >/dev/null; [ -z "$3" ] || { sleep 3; return; }
    espera "llega el fondo ($1)" "skene._ventana&&skene._asomado&&skene._ventana!==globalThis._vieja"
    ver 'void (globalThis._vieja=skene._ventana)' >/dev/null; sleep 1
}
ver 'Main.overview.hide()' >/dev/null
"$SKENE" servicio 2>"$DIR/serv.log" & S=$!
sleep .8; cambia "el primero" "$UNA"
gjs -c 'imports.gi.versions.Gtk="4.0";const {Gtk,GLib}=imports.gi;Gtk.init();for(const title of ["escritorio","programa"])new Gtk.Window({title}).present();new GLib.MainLoop(null,false).run()' >/dev/null 2>&1 & G=$!
espera "abren las ventanas" 'global.get_window_actors().filter(a=>["escritorio","programa"].includes(a.meta_window.title)&&a.visible&&a.opacity===255).length===2'
ver 'void (globalThis.la=t=>global.get_window_actors().map(a=>a.meta_window).find(w=>w.title===t),la("programa").focus(global.display.get_current_time_roundtrip()),la("escritorio").set_type?.(Meta.WindowType.DESKTOP),global.display.connect("notify::focus-window",()=>_focos.push(global.display.focus_window?.title??"nadie")))' >/dev/null
caso() {
    sleep .3; local antes; antes=$(foco); cambia "$1" "$2" "$3"
    [[ $(foco) == "$antes" ]] && echo "bien  $1: sigue en $antes" || { echo "MAL   $1: de $antes a $(foco), pasó por $(ver _focos)"; mal=1; }
}
ver 'la("escritorio").focus(global.display.get_current_time_roundtrip())' >/dev/null; caso "en el escritorio" "$OTRA"
ver 'la("programa").focus(global.display.get_current_time_roundtrip())' >/dev/null; caso "en un programa" "$UNA"; caso "con el mismo motor" "$OTRA" mismo
ver 'global.display.unset_input_focus(global.display.get_current_time_roundtrip())' >/dev/null; caso "en nadie" "$UNA"
kill $G; "$SKENE" quita; kill $S
[ $mal = 0 ] && echo "Foco OK" || echo "Foco MAL"
