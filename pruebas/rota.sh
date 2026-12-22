# El cambio solo, a tus espaldas. Con el binario de pruebas, donde un minuto dura
# un segundo: cargo build --release --features prisa --target-dir target/prisa
E() { "$SKENE" estado; }
ver 'Main.overview.hide()' >/dev/null
"$SKENE" servicio 2>"$DIR/serv.log" & S=$!; sleep 1
"$SKENE" rota 90s 2>&1 | head -1; "$SKENE" rota 4m "4k"; "$SKENE" pon "${1:-899497344}" >/dev/null; sleep 3
echo "rota: $("$SKENE" rota) | $(E)"; a=$(E | cut -d' ' -f1)
sleep 5; echo "vencido y a la vista, espera: $(E)"; [ "$a" = "$(E | cut -d' ' -f1)" ] && echo bien || echo MAL
gnome-text-editor --standalone >/dev/null 2>&1 & X=$!; sleep 1.5
ver 'global.display.get_tab_list(0,null)[0].maximize(3)' >/dev/null; sleep 4
b=$(E | cut -d' ' -f1); echo "al taparlo cambia: $(E)"; [ "$a" != "$b" ] && echo bien || echo MAL
sleep 8; echo "tapado y sin ver, no gasta otro: $(E)"; [ "$b" = "$(E | cut -d' ' -f1)" ] && echo bien || echo MAL
ver 'global.display.get_tab_list(0,null)[0].minimize()' >/dev/null; sleep 1.5; echo "de vuelta: $(E)"
gsettings set org.gnome.desktop.interface enable-animations false; sleep 1; echo "sin animaciones: $(E)"
gsettings set org.gnome.desktop.interface enable-animations true; sleep 1; echo "con animaciones: $(E)"
"$SKENE" rota no; echo "apagado: $("$SKENE" rota)"; echo "otro: $("$SKENE" otro frieren)"; sleep 3; E
kill $X $S
