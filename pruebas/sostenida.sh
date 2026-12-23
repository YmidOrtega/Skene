# La flecha sostenida de punta a punta: ningún cuadro debe tardar de más.
# IMAGENES=<carpeta>. Va, vuelve sin miniaturas guardadas y repite ya con ellas.
. "$(dirname "$0")/teclado.sh"
mkdir -p "$DIR/estado/skene"; [ -n "${IMAGENES:-}" ] && printf %s "$IMAGENES" > "$DIR/estado/skene/imagenes"
ver 'Main.overview.hide()' >/dev/null; "$SKENE" servicio 2>"$DIR/serv.log" & S=$!; sleep 1
ver 'void (()=>{const p=Object.getPrototypeOf(skene._carrusel);globalThis._F={};for(const n of ["_enfocar","_tarjeta","_cuadro","_colocar","_titular","_asomar"]){const o=p[n];p[n]=function(...a){const t=GLib.get_monotonic_time();try{return o.apply(this,a)}finally{const d=(GLib.get_monotonic_time()-t)/1000,r=_F[n]??=[0,0,0];r[0]++;r[1]+=d;r[2]=Math.max(r[2],d)}}}
globalThis._P=[];let u=0;global.stage.connect("after-paint",()=>{const t=GLib.get_monotonic_time(),c=skene._carrusel;if(u&&c._capa)_P.push([(t-u)/1000,c._indice,[...c._tarjetas.values()].filter(x=>x.visible&&!x.get_children().some(h=>h.content)).length]);u=t})})()' >/dev/null
correr() { ver "void (()=>{_P.length=0;for(const k in _F)delete _F[k];const c=skene._carrusel,n=c._items.length;let i=0;globalThis._ya=false;const paso=()=>{c._enfocar(c._indice+($2));return ++i<n||!(_ya=true)};GLib.timeout_add(GLib.PRIORITY_DEFAULT,33,paso)})()" >/dev/null
for _ in $(seq 40); do sleep .3; [ "$(ver _ya)" = "('true',)" ] && break; done; sleep .4
ver '({p:_P,f:_F,n:skene._carrusel._items.length})' > "$DIR/$1.txt"; python3 - "$DIR/$1.txt" "$1" <<'P'
import sys, ast, json
d = json.loads(ast.literal_eval(open(sys.argv[1]).read())[0]); t = [x[0] for x in d['p']]; o = sorted(t)
lentos = [(x[1], round(x[0])) for x in d['p'] if x[0] > 25]
print(f"{sys.argv[2]}: {d['n']} fondos, {len(t)} cuadros, p95 {o[int(len(o)*.95)]:.0f} ms, peor {o[-1]:.0f} ms, lentos {len(lentos)} {lentos[:14]}, vacías a la vista {sum(x[2] for x in d['p'])/len(d['p']):.1f}")
print('   ' + '; '.join(f"{k} x{v[0]} total {v[1]:.0f} máx {v[2]:.1f}" for k, v in d['f'].items()))
P
}
atajo 1.5; ver 'skene._carrusel._enfocar(0)' >/dev/null; sleep .8
correr sin-guardar 1; sleep "${REPOSO:-3}"; correr vuelta -1; correr guardadas 1; correr guardadas-vuelta -1
tecla "'Escape'"; kill $S
