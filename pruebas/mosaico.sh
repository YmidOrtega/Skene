listo() { for _ in $(seq 60); do ver '!!skene?._ventana' | grep -q true && break; sleep 0.2; done; }
poner() { ver "((i,x,y,w,h)=>{const v=global.display.get_tab_list(0,null)[i];v.move_resize_frame(false,x,y,w,h)})($1)" >/dev/null; }
ver 'Main.overview.hide()' >/dev/null; "$SKENE" servicio & S=$!; sleep 1
"$SKENE" pon 899497344 >/dev/null; listo; sleep 4.5
gnome-text-editor --standalone >/dev/null 2>&1 & A=$!; gnome-text-editor --standalone >/dev/null 2>&1 & B=$!
for _ in $(seq 40); do ver 'global.display.get_tab_list(0,null).length' | grep -q "'2'" && break; sleep 0.25; done; sleep 1.5
echo "dos ventanas sueltas: $("$SKENE" estado)"
poner '0,8,40,948,1032'; poner '1,964,40,948,1032'; sleep 1.2; echo "mosaico con huecos de 8 px: $("$SKENE" estado)"; ver "foto('$DIR/m.png')" >/dev/null
poner '1,964,40,948,600'; sleep 1; echo "queda un cuarto libre: $("$SKENE" estado)"
poner '1,964,40,948,1032'; sleep 1; echo "tapado otra vez: $("$SKENE" estado)"
ver 'global.display.get_tab_list(0,null)[0].minimize()' >/dev/null; sleep 1; echo "minimizas una: $("$SKENE" estado)"
kill $A $B; sleep 1; echo "cerradas: $("$SKENE" estado)"; "$SKENE" quita; kill $S
