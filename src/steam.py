import ctypes as c
import os
import sys
import time

biblioteca, fondo = sys.argv[1], int(sys.argv[2])
os.environ["SteamAppId"] = "431960"
P = c.c_void_p


def metodo(objeto, lugar, da, *pide):
    tabla = c.cast(c.cast(objeto, c.POINTER(P))[0], c.POINTER(P))
    f = c.CFUNCTYPE(da, P, *pide)(tabla[lugar])
    return lambda *a: f(objeto, *a)


class Aviso(c.Structure):
    _fields_ = [("usuario", c.c_int), ("cual", c.c_int), ("datos", P), ("mide", c.c_int)]


class Respuesta(c.Structure):
    _layout_, _pack_ = "ms", 4
    _fields_ = [("resultado", c.c_int), ("fondo", c.c_uint64)]


# Cada versión de una interfaz de Steam congela el orden de sus funciones: los
# números de abajo valen para estas dos, traiga Steam las que traiga.
CLIENTE, TALLER = b"SteamClient017", b"STEAMUGC_INTERFACE_VERSION020"
CANCELADA = 1315

voz = os.dup(2)
os.dup2(os.open(os.devnull, os.O_WRONLY), 2)


def salir(por):
    os.dup2(voz, 2)
    sys.exit(por)


try:
    steam = c.CDLL(biblioteca)
except OSError:
    salir("no encuentro las piezas de Steam")
steam.CreateInterface.restype = P
steam.Steam_BGetCallback.restype = steam.Steam_GetAPICallResult.restype = c.c_bool
cliente = steam.CreateInterface(CLIENTE, None)
if not cliente:
    salir("esta versión de Steam no se deja preguntar")
tubo = metodo(cliente, 0, c.c_int)()
usuario = tubo and metodo(cliente, 2, c.c_int, c.c_int)(tubo)
if not usuario:
    salir("abre Steam y vuelve a intentarlo: la suscripción se cancela ahí")
taller = metodo(cliente, 12, P, c.c_int, c.c_int, c.c_char_p)(usuario, tubo, TALLER)
if not taller:
    salir("esta versión de Steam no se deja preguntar")


def cuantas():
    return metodo(taller, 74, c.c_uint32)()


def suscrito():
    n = cuantas()
    todos = (c.c_uint64 * n)()
    metodo(taller, 75, c.c_uint32, P, c.c_uint32)(todos, n)
    return fondo in todos


def cancelar():
    if not cuantas():
        return "Steam aún no carga tus suscripciones: espera un poco"
    if not suscrito():
        return ""
    llamada = c.c_uint64(metodo(taller, 73, c.c_uint64, c.c_uint64)(fondo))
    aviso, r, fallo = Aviso(), Respuesta(), c.c_bool()
    limite = time.monotonic() + 15
    while time.monotonic() < limite:
        while steam.Steam_BGetCallback(tubo, c.byref(aviso)):
            steam.Steam_FreeLastCallback(tubo)
        if steam.Steam_GetAPICallResult(
            tubo, llamada, c.byref(r), c.sizeof(r), CANCELADA, c.byref(fallo)
        ):
            if fallo or r.resultado != 1:
                return f"Steam no quiso cancelar la suscripción (código {r.resultado})"
            return ""
        time.sleep(0.02)
    return "Steam no contestó: mira si tienes internet"


error = cancelar()
metodo(cliente, 4, None, c.c_int, c.c_int)(tubo, usuario)
metodo(cliente, 1, c.c_bool, c.c_int)(tubo)
salir(error or 0)
