# Al elegir, el fondo que tenías no vuelve a verse ni un cuadro.
# IMAGENES=<carpeta con rojo.png y verde.png, lisas>. Los animados no llevan ni rojo
# ni verde puros en la esquina que se mira.
. "$(dirname "$0")/teclado.sh"
mkdir -p "$DIR/estado/skene"; printf %s "$IMAGENES" > "$DIR/estado/skene/imagenes"
A=${ANIMADO:-827961360} B=${OTRO:-899497344}
for k in picture-uri picture-uri-dark; do gsettings set org.gnome.desktop.background $k "file://$IMAGENES/rojo.png"; done
# En cada cuadro: qué tanto queda del carrusel, cuánto se ve la copia de la ventana
# vieja y el color real en una esquina libre de tarjetas.
ver 'void (globalThis.Tiro=(await import("gi://Shell")).default.Screenshot,globalThis.grabar=()=>{const vieja=skene._ventana?.get_id(),capa=skene._carrusel._capa,t0=GLib.get_monotonic_time(),l=globalThis._cuadros=[];if(globalThis._id)global.stage.disconnect(_id);let ocupado=false;
globalThis._id=global.stage.connect("after-paint",()=>{let v=0;try{v=capa.get_parent()?capa.opacity:0}catch(e){};let a=0;if(vieja&&skene._ventana?.get_id()===vieja)for(const c of skene._copias)if(c.source&&c.mapped)a=Math.max(a,c.opacity/255);const q=[Math.round((GLib.get_monotonic_time()-t0)/1000),v,a,null];l.push(q);
if(!ocupado){ocupado=true;const s=new Tiro();s.pick_color(200,950,(o,r)=>{ocupado=false;try{const [,c]=s.pick_color_finish(r);q[3]=[c.red,c.green,c.blue]}catch(e){q[3]=String(e)}})}})})' | grep -v null
elegir() { # qué, nombre, espera antes de Enter, qué no debe verse
    atajo 1.2; ver "(c=>{const i=c._items.findIndex(t=>t.id==='$1'||t.titulo==='$1');c._enfocar(i);return i})(skene._carrusel)" >/dev/null; sleep "$3"
    ver 'grabar()' >/dev/null; tecla "'Return'"; sleep 2.8
    ver '_cuadros' > "$DIR/$2.txt"; python3 - "$DIR/$2.txt" "$2" "$4" <<'P'
import sys, ast, json
c = json.loads(ast.literal_eval(open(sys.argv[1]).read())[0]); no = sys.argv[3]
i = next((k for k, x in enumerate(c) if x[1] < 255), 0)  # desde que el carrusel empieza a irse
def visto(op, a, rgb):
    if no == 'animado': return a * (1 - op / 255)
    if not isinstance(rgb, list): return 0
    r, g, b = rgb
    d = r - max(g, b) if no == 'rojo' else g - max(r, b)
    return max(0, d) / 255
v = [(x[0], visto(*x[1:])) for x in c[i:]]
malos = [m for m in v if m[1] > .02]
print(f"{sys.argv[2]}: {len(v)} cuadros ({sum(isinstance(x[3], list) for x in c[i:])} con color), el anterior en {len(malos)}" +
      (f" ({malos[0][0]} a {malos[-1][0]} ms, hasta {max(m[1] for m in malos):.0%}) -> MAL" if malos else " -> bien"))
P
}
ver 'Main.overview.hide()' >/dev/null; "$SKENE" servicio 2>"$DIR/serv.log" & S=$!; sleep 1
elegir verde imagen-a-imagen .9 rojo
elegir rojo de-prisa .02 verde
elegir "$A" imagen-a-animado .9 rojo
elegir "$B" animado-a-animado .9 animado
sleep 1; elegir verde animado-a-imagen .9 animado
elegir "$A" imagen-a-animado-otra-vez .02 verde
"$SKENE" quita; kill $S
