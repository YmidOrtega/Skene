# Cuánto tarda en abrir el carrusel: del atajo a cada cosa que se ve.
# VECES=<n>  FONDO=<id>  La primera apertura va aparte: es la que carga todo.
. "$(dirname "$0")/teclado.sh"
ver 'void (globalThis.medir=()=>{const c=skene._carrusel,L=globalThis._L={t0:0,q:[],f:{}};const ms=()=>(GLib.get_monotonic_time()-L.t0)/1000;
if(!globalThis._visto){globalThis._visto=true;const p=Object.getPrototypeOf(c);
for(const n of ["alternar","_enfocar","_cuadro","_tarjeta"]){const o=p[n];p[n]=function(...a){const L=globalThis._L,t=(GLib.get_monotonic_time()-L.t0)/1000;try{return o.apply(this,a)}finally{const r=L.f[n]??=[t,0,0];r[1]+=(GLib.get_monotonic_time()-L.t0)/1000-t;r[2]++}}}
global.stage.connect("after-paint",()=>{const L=globalThis._L;if(!c._capa||!L.t0||L.q.length>150)return;const v=[...c._tarjetas.values()];L.q.push([(GLib.get_monotonic_time()-L.t0)/1000,c._capa.opacity,v.length,v.filter(t=>t.get_children().some(h=>h.content)).length])})}
L.t0=GLib.get_monotonic_time()})' >/dev/null
W="'Super_L','Shift_L','w'"
una() { ver "void (()=>{medir();globalThis._t??=(Clutter.get_default_backend?.()??global.stage.context.get_backend()).get_default_seat().create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);const k=[$W].map(n=>Clutter['KEY_'+n]);k.forEach(x=>_t.notify_keyval(GLib.get_monotonic_time(),x,1));k.reverse().forEach(x=>_t.notify_keyval(GLib.get_monotonic_time(),x,0))})()" >/dev/null
sleep "${1:-.7}"; ver '_L' >> "$DIR/apertura.txt"; tecla "'Escape'"; sleep .5; }
ver 'Main.overview.hide()' >/dev/null; "$SKENE" servicio 2>"$DIR/serv.log" & S=$!; sleep 1
[ -n "${FONDO:-}" ] && { "$SKENE" pon "$FONDO" >/dev/null; sleep 5; }
una 3; for _ in $(seq "${VECES:-12}"); do una; done
[ -n "${FONDO:-}" ] && "$SKENE" quita; kill $S
python3 - "$DIR/apertura.txt" <<'P'
import sys, ast, json, statistics as s
def leer(l):
    d = json.loads(ast.literal_eval(l)[0]); q = d['q']; f = d['f']
    a = lambda c: next((x[0] for x in q if c(x)), float('nan'))
    lleno = max(x[3] for x in q)
    return {'atajo recibido': f['alternar'][0], 'armarlo (ocupa GNOME)': f['alternar'][1],
            'primer cuadro visible': a(lambda x: x[1] > 0), 'llega la lista': f.get('_enfocar', [float('nan')])[0],
            'poner tarjetas': f.get('_enfocar', [0, 0])[1], 'subir imágenes': f.get('_cuadro', [0, 0])[1],
            'primera miniatura': a(lambda x: x[3] > 0), 'todas las miniaturas': a(lambda x: x[3] == lleno and lleno),
            'opaco': a(lambda x: x[1] == 255), 'miniaturas': lleno}
r = [leer(l) for l in open(sys.argv[1]) if l.startswith('(')]
print(f"{'':24}{'primera':>9}{'mediana':>9}{'peor':>9}")
for k in r[0]: print(f"{k:24}{r[0][k]:9.1f}{s.median(x[k] for x in r[1:]):9.1f}{max(x[k] for x in r[1:]):9.1f}")
P
