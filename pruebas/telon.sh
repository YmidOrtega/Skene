# Con un animado elegido, la imagen de GNOME no debe asomar ni un cuadro.
# Antes: en <carpeta>, wallpapi@shalnark en datos/gnome-shell/extensions, una imagen
# magenta en papel/ (picture-uri, picture-uri-dark y `folder` de Wallpapi) y el
# número de un animado en estado/skene/fondo.
. <(grep -E '^(W=|tecla\(\)|escribe\(\))' "$(dirname "$0")/carrusel.sh")
n=0
mira() { local fin=$((SECONDS + $2)); while [ $SECONDS -lt $fin ]; do n=$((n+1)); ver "foto('$DIR/$1-$(printf %03d $n).png')" >/dev/null; done; }
elige() { tecla "'Super_L','Shift_L','w'"; sleep 1; escribe "$1"; sleep 0.4; tecla "'Return'"; }
ver 'Main.overview.hide()' >/dev/null; sleep 0.6
mira entrar 1
"$SKENE" servicio 2>"$DIR/serv.log" & S=$!
mira entrar 7
elige kohane; mira cambiar 7
"$SKENE" pon 827961360 >/dev/null; mira orden 4
ver 'Main.overview.show()' >/dev/null; sleep 0.6; mira actividades 2; ver 'Main.overview.hide()' >/dev/null; sleep 0.6
echo "puesto: $("$SKENE" estado)"
elige magenta; sleep 0.6; mira imagen 2
"$SKENE" pon 827961360 >/dev/null; sleep 0.8; mira volver 4
"$SKENE" quita >/dev/null; sleep 0.8; mira quitar 1
kill $S
python3 - "$DIR" <<'P'
import sys, glob, os, collections
from PIL import Image
r = collections.defaultdict(list)
for f in sorted(glob.glob(sys.argv[1] + '/*-[0-9][0-9][0-9].png')):
    p = Image.open(f).convert('RGB').resize((192, 108)).tobytes()
    r[os.path.basename(f)[:-8]].append(sum(p[i] > 70 and p[i+2] > 70 and p[i+1] * 3 < p[i] and abs(p[i] - p[i+2]) < 12 for i in range(0, len(p), 3)) / 20736)
for k, v in r.items():
    debe = k in ('imagen', 'quitar')
    bien = min(v) > .5 if debe else max(v) < .02
    print(f"{k}: {len(v)} fotos, tu imagen en {sum(x > .02 for x in v)} (máx {max(v):.0%}) -> {'bien' if bien else 'MAL'}")
P
