# Skene

*Skené*: en el teatro griego, lo que está detrás de los actores, donde se
pintaba el decorado. Skene pone los fondos de tu Wallpaper Engine detrás de
GNOME en Wayland, dibujados por el motor original.

## Cómo funciona

- **El motor es el de verdad.** Wallpaper Engine corre con el Proton de Steam y
  dibuja en una ventana sin bordes (`-playInWindow`).
- **Los videos van aparte.** Proton les daña el color, así que los reproduce
  GStreamer (`src/video.js`), decodificados en la gráfica y en vueltas sin
  corte. La caja solo le deja ver ese archivo.
- **Suena y baila, pero no te oye.** El motor tiene su propia puerta de audio
  (`src/sonido.conf`): oye lo que sale por tus parlantes, y si pide el micrófono
  recibe eso mismo. No puede cambiar tu salida ni el volumen de otras apps.
- **Sigue al ratón** mientras pasas por el escritorio, moviendo el cursor interno
  de Xwayland; el tuyo no se toca.
- **La extensión lo pinta dentro del fondo de GNOME.** La ventana queda
  invisible y sin clics: íconos, clic derecho y actividades siguen igual.
- **Tapado, no gasta.** Con una ventana maximizada, un juego o la sesión
  bloqueada, el motor se congela: 0 % de CPU.
- **Encerrado.** Los fondos los hacen desconocidos. El motor corre en `bwrap`
  sin internet, sin micrófono, sin cámara y sin ver tu carpeta personal ni la
  sesión de Steam. Lo que no tapa: comparte Xwayland con las demás apps X11.

## Usar

```sh
./scripts/instalar.sh      # y cierra sesión la primera vez
skene lista shinobu        # tus fondos
skene pon frieren          # por título o por número
skene pausa | sigue | quita | estado
skene sonido si | no       # el del fondo; tu música lo mueve igual
```

Necesita Wallpaper Engine y Proton Experimental instalados en Steam.

### Con Wallpapi

Si tienes la extensión [Wallpapi](https://github.com/SSHounaks/wallpapi),
`Super+Shift+W` muestra tus imágenes, escenas y videos juntos, y puedes escribir
para filtrar. Skene no modifica sus archivos: se engancha mientras las dos están
encendidas. Si Wallpapi cambia por dentro, sigue funcionando sin los animados.

## Lo que falta

- Webs: suelen bajar código de internet, y la caja no tiene. No se ponen.
- Videos que no midan como tu pantalla: salen con franjas negras.
- Clics en las escenas: el escritorio se los queda para tus íconos.
- Más de un monitor: hoy la misma imagen se repite en todos.

## Probar

`pruebas/aislado.sh <carpeta> pruebas/fondo.sh` levanta un GNOME invisible, con
su propia configuración, y recorre todo con el motor real. `pruebas/carrusel.sh`
hace lo mismo con el carrusel y un teclado virtual; `pruebas/video.sh`, con un
video; `pruebas/sentidos.sh`, con parlantes, micrófono y ratón de mentira
(necesita un `ritmo.wav` con ruido en la carpeta).
