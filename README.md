<img src="docs/img/portada.svg" alt="Skene: Wallpaper Engine, behind your GNOME. Covered, 0% CPU; no internet; no microphone." width="100%">

**Your Wallpaper Engine wallpapers, behind GNOME on Wayland, drawn by the original engine inside a sandbox.**
In Greek theatre, the *skené* stood behind the actors: it was where the scenery was painted.

<p align="center"><img src="docs/img/skene.webp" alt="The carousel open with the search “pjsk”: four animated wallpapers and, behind them, the current one." width="820"></p>

## What sets it apart

- **The engine is the real one.** Scenes are drawn by Wallpaper Engine itself, on Steam's Proton. Videos, whose
  colours Proton breaks, go through GStreamer.
- **It is the background, not a window.** The picture is painted inside GNOME's own background, so icons,
  right-click and the overview work as always.
- **Unseen, it costs nothing.** It freezes under a maximized window, under tiled windows that cover the desktop,
  in a game, or on the lock screen.
- **Locked in.** Wallpapers are made by strangers. The engine runs with no internet, no camera, and no view of
  your home folder or your Steam session.
- **It plays and dances, but cannot hear you.** It has its own audio door: it hears what your speakers play, and
  if it asks for the microphone it gets that same sound.
- **It follows the mouse** while you cross the desktop.

## Measured, not claimed

| | In view | Covered | Memory |
|---|---:|---:|---:|
| Scene, 30 fps | **13%** | **0%** | 392 MB |
| 1080p video, 60 fps | **24%** | **0%** | 283 MB |
| 4K video, 60 fps | **28%** | **0%** | 291 MB |
| Skene, no wallpaper set | **0%** | | 2.5 MB |

<sub>Measured on 22 December 2026 with `pruebas/medir.py`, in a separate 1920×1080 GNOME with an RTX 4060 Ti.
Percentages are of a single core and include what GNOME spends painting; they move a few points between runs.
Covering the wallpaper does not free its memory.</sub>

Video never leaves the graphics card: it is decoded, scaled to the screen and handed over right there. Copying it
to memory and back made 4K cost up to 80%.

## Use it

`Super+Shift+W`, with the [Wallpapi](https://github.com/SSHounaks/wallpapi) extension, brings your pictures,
scenes and videos together. Type to filter, Enter to set. From the terminal (commands are in Spanish):

```sh
skene lista shinobu        # list your wallpapers
skene pon frieren          # set one, by title or number
skene pausa | sigue        # pause, resume
skene quita | estado       # remove, status
skene sonido si | no       # its own sound; your music moves it either way
```

## Install

You need GNOME 50, `bwrap`, Rust and, on Steam, Wallpaper Engine (your own copy) and Proton Experimental.

```sh
./scripts/instalar.sh      # then log out and back in, the first time
./scripts/instalar.sh --quitar   # uninstall
```

## What it does not do

- **Web wallpapers.** They usually download code from the internet, and the sandbox has none.
- **Clicks on scenes.** The desktop keeps them for your icons.
- **One wallpaper per monitor.** The same picture repeats on all of them.
- **Isolation from X11.** Scenes share Xwayland with your other X11 apps and could, in theory, watch them. Videos
  run on Wayland and cannot.
- **Other graphics cards.** It has only been tested on NVIDIA.

## Test it

`cargo test` covers the program. `pruebas/aislado.sh <folder> <script>` starts an invisible GNOME, with its own
settings and fake speakers and microphone, and runs the real engine in it:

| Script | Walks through |
|---|---|
| `fondo.sh` | A scene, end to end |
| `video.sh` | Videos that move, stop and come back |
| `carrusel.sh` | The carousel, with a virtual keyboard (needs a copy of Wallpapi) |
| `sentidos.sh` | Sound, music and mouse (needs a `ritmo.wav` with noise) |
| `mosaico.sh` | Freezing under tiled windows |
| `terco.sh` | Reopening the engine when its window never arrives |

They name specific Workshop wallpapers by number: change them for ones you have.

Skene is not affiliated with Wallpaper Engine and includes no part of it. The wallpapers in the screenshot belong
to their authors.

---

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/seal-dark.svg">
  <img src="docs/img/seal-light.svg" alt="Seal: Skene, handbuilt by Ymid. A black hole ringed by 73 ticks, one for each byte of its walls." width="880">
</picture>

<sub>Each tick of the ring is a byte of the options that wall the engine in; in wine, the one that takes its
internet away. The test `las_paredes_son_las_del_sello`, in [`motor.rs`](src/motor.rs), pins it.
By [Ymid Ortega](https://github.com/YmidOrtega).</sub>
