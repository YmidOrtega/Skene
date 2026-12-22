#!/usr/bin/env python3
"""Cuánto gasta Skene y el GNOME que lo pinta: CPU, memoria, GPU y energía.

    medir.py <carpeta de la prueba> <segundos> <etiqueta> [--hilos]

Solo cuenta lo nacido en esa carpeta: no se confunde con otro Wine abierto.
"""
import collections, os, subprocess, sys, threading, time

carpeta, segundos, etiqueta = sys.argv[1], float(sys.argv[2]), sys.argv[3]
hz = os.sysconf("SC_CLK_TCK")
CUENTAN = ("wallpaper64", "wineserver", "winedevice", "services.exe", "explorer.exe", "plugplay", "svchost",
           "rpcss", "gjs", "pipewire", "gnome-shell", "Xwayland", "skene", "python3", "steam.exe", "conhost", "tabtip", "bwrap", "xalia")


def nuestros():
    hay = {}
    for p in filter(str.isdigit, os.listdir("/proc")):
        try:
            nombre = open(f"/proc/{p}/comm").read().strip()
            if not nombre.startswith(CUENTAN) or int(p) == os.getpid():
                continue
            entorno = open(f"/proc/{p}/environ", "rb").read()
            orden = open(f"/proc/{p}/cmdline", "rb").read()
            if carpeta.encode() in entorno + orden:
                hay[p] = nombre
        except OSError:
            pass
    return hay


def tics(ruta):
    c = open(ruta).read().rsplit(") ", 1)[1].split()
    return int(c[11]) + int(c[12])


def leer(ps, hilos):
    r = {}
    for p, n in ps.items():
        try:
            if hilos:
                for t in os.listdir(f"/proc/{p}/task"):
                    r[f"{n}:{open(f'/proc/{p}/task/{t}/comm').read().strip()}:{t}"] = tics(f"/proc/{p}/task/{t}/stat")
            else:
                r[f"{n}:{p}"] = tics(f"/proc/{p}/stat")
        except OSError:
            pass
    return r


gpu = []


def vigilar(fin):
    while time.time() < fin:
        o = subprocess.run(["nvidia-smi", "--query-gpu=utilization.gpu,power.draw", "--format=csv,noheader,nounits"],
                           capture_output=True, text=True).stdout.split(",")
        if len(o) == 2:
            gpu.append((float(o[0]), float(o[1])))
        time.sleep(0.5)


ps = nuestros()
hilos = "--hilos" in sys.argv
a, t0 = leer(ps, hilos), time.time()
v = threading.Thread(target=vigilar, args=(t0 + segundos,))
v.start(); time.sleep(segundos)
b, dt = leer(ps, hilos), time.time() - t0
v.join()
suma = collections.Counter()
for k in b:
    if k in a:
        suma[k if hilos else k.split(":")[0]] += 100 * (b[k] - a[k]) / hz / dt
mb = 0
for p, n in ps.items():
    if n not in ("gnome-shell", "Xwayland"):
        try:
            mb += next(int(l.split()[1]) for l in open(f"/proc/{p}/smaps_rollup") if l.startswith("Pss:")) / 1024
        except (OSError, StopIteration):
            pass
g = [sum(x) / len(gpu) for x in zip(*gpu)] if gpu else [0, 0]
print(f"{etiqueta}: CPU {sum(suma.values()):.1f}%  memoria {mb:.0f} MB  GPU {g[0]:.0f}% {g[1]:.0f} W | "
      + "  ".join(f"{k} {c:.1f}" for k, c in suma.most_common(16 if hilos else 9) if c >= 0.3))
