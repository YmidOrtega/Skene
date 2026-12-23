<img src="docs/img/portada.svg" alt="Skene: Wallpaper Engine, behind your GNOME. Covered, 0% CPU; no internet; no microphone." width="100%">

> **You are on the `rattle` branch**, where the service is written in another language: Rattle, whose compiler checks
> proofs. It is a finished experiment, kept for reference. The findings and their evidence are in
> [`rattle/README.md`](rattle/README.md). To install Skene, use
> [`main`](https://github.com/YmidOrtega/Skene/tree/main), written in Rust.

**Your Wallpaper Engine wallpapers, behind GNOME on Wayland, drawn by the original engine inside a sandbox.**
In Greek theatre, the *skené* stood behind the actors: it was where the scenery was painted.

<p align="center"><img src="docs/img/skene.webp" alt="The carousel: nine slanted cards over the current wallpaper, the chosen one in the middle, and Iris, a small black hole, above them." width="820"></p>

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
- **Its own settings, over the real thing.** Many scenes bring controls: colours, particles, a clock. Move one and the
  wallpaper changes behind the panel as you do. Steam's copy is never touched.
- **It changes behind your back.** Set a timer and the next wallpaper waits until a window covers the desktop: you
  come back to a new one and never see the switch. If you keep looking, it gives you five more minutes. It never
  spends one you have not seen, nor interrupts a full screen.

## How it works

Skene does not imitate Wallpaper Engine. It runs it, hides it, and shows what it paints in the right place.

```
 Wallpaper Engine (Proton)  ─┐  sandbox      an ordinary window      GNOME's background
 or GStreamer, for videos   ─┴─ bubblewrap ─▶ made invisible     ─▶  a live copy of it
              ▲                                                            │
              └──── skene, a small Rust service ◀── "it is covered now" ───┘
```

1. **The service** (`src/`, Rust) starts one engine per wallpaper inside a sandbox. Scenes run on *your* copy of
   Wallpaper Engine, on Proton. Videos skip it and go to GStreamer, which decodes them on the graphics card.
2. **The engine opens a window**, as it would on Windows. It has no idea it is a wallpaper.
3. **The extension** (`extension/`, JavaScript inside GNOME) finds that window, makes it transparent and deaf to
   clicks, and paints a live copy of it inside GNOME's own background. That is why your icons and the overview never
   notice.
4. **When nothing can see it, it stops.** The extension measures how much desktop is showing and tells the service,
   which freezes the engine's processes. They keep their last frame and use no processor until you come back.
5. **Sound goes through its own door**: a second PipeWire server only for the wallpaper. It can play, and it can
   listen to what your speakers play. It cannot reach the microphone or other apps' volume.
6. **The mouse is passed on by hand.** Under Wayland the engine cannot see your pointer over the desktop, so the
   extension reports it and Skene moves the one inside Xwayland.

Some of it you only notice when it is missing. A new wallpaper appears when the engine draws its first real frame,
not after a fixed wait. Panels blurred by other extensions get a small still once per second, because blurring a
moving picture 30 times a second cost GNOME more than the wallpaper itself. Iris is drawn once, in layers, and the
graphics card moves them.

**What the sandbox allows, exactly.** The engine sees your system files, read only, plus the wallpapers, its own
folder and the graphics card. Your home, `/tmp`, other disks under `/mnt` and `/media`, other processes, cameras and
the network are not there.

Skene stands on work by others: Wallpaper Engine, Proton and Wine, bubblewrap, GStreamer, PipeWire and GNOME.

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

The carousel is complete **26 ms** after the shortcut. With an arrow held across 124 wallpapers, 95% of the frames
took 20 ms or less; the worst of four passes, 45 ms.

<sub>Same setup, at 60 Hz, where a frame lasts 17 ms. Median of 12 openings, not counting the first.</sub>

Video never leaves the graphics card: it is decoded, scaled to the screen and handed over right there. Copying it
to memory and back made 4K cost up to 80%.

## Use it

Press `Super+Shift+W` to open the carousel. Browse with the arrow keys, the mouse wheel or a click on a side
card. Press Enter or click the center card to set the wallpaper. Escape closes the picker.

<p align="center"><img src="docs/img/iris.webp" alt="Iris opened: the options to change on a timer, with sound or in silence, another at random, pause, and folder and shortcut." width="620"></p>

Iris, the eye above the carousel, goes into orbit when the selection changes; drag and release it to launch it by
hand. **Click it, or the word under it, for the options** (or press F2): change on a timer, sound, pause, another at
random. The speaker beside it silences the wallpaper at once, and so does the M key.

When a wallpaper brings settings, **Personalizar** (customise) appears under its title; E opens it too. Up and down move,
left and right change, Delete puts one back as its author left it. Each wallpaper remembers yours. Settings that ask
for a file of yours are left out: the engine cannot see your files.

**Buscar más**, beside the speaker, opens the Workshop in Steam. Subscribe there, and the next time you open the
carousel it stops at the new one.

Delete asks before removing a wallpaper: it cancels its Workshop subscription in Steam, which must be open, and then
deletes the folder. Without the first step, Steam would download it again.

Your own pictures share the row with the animated ones. The pictures folder, the shortcut and the words that filter
the timer are one step further, in the Extensions app. With animations turned off or power saver on, wallpapers and
Iris hold still.

From the terminal (commands are in Spanish):

```sh
skene lista shinobu        # list your wallpapers
skene pon frieren          # set one, by title or number
skene otro                 # surprise me
skene rota 2h pjsk         # a new one every 2 hours, only among those that say "pjsk"
skene rota no              # stop changing
skene pausa | sigue        # pause, resume
skene quita | estado       # remove, status
skene elimina 827148653    # unsubscribe and delete one, by number
skene sonido si | no       # its own sound; your music moves it either way
```

## Install

```sh
git clone https://github.com/YmidOrtega/Skene && cd Skene
./scripts/instalar.sh            # then log out and back in
./scripts/instalar.sh --quitar   # uninstall
```

It works on GNOME 45 to 51. The installer looks for what is missing and asks `apt`, `dnf`, `pacman` or `zypper`
only for that. If you have no Rust, it brings one to compile and deletes it when done. Tried from scratch on
Ubuntu 24.04, Fedora 43 and Arch.

Two things only you can add, on Steam: Wallpaper Engine (your own copy) and Proton Experimental. Without them you
still have the carousel for your pictures.

## What it does not do

- **Start the first scene at once.** Wallpaper Engine takes two to three seconds to open. From then on, scenes change
  inside the same engine, in about one.
- **Scenes with an H.264 video inside.** Proton ships without that decoder and the engine crashes. Skene closes it,
  brings back what you had and leaves that one out of the shuffle. Plain video wallpapers are fine.
- **Web wallpapers.** They usually download code from the internet, and the sandbox has none.
- **Clicks on scenes.** The desktop keeps them for your icons.
- **One wallpaper per monitor.** The same picture repeats on all of them.
- **Isolation from X11.** Scenes share Xwayland with your other X11 apps and could, in theory, watch them. Videos
  run on Wayland and cannot.
- **Other graphics cards.** It has only been tested on NVIDIA.

## Make it yours

Fork it, change it, or tell me what is wrong: [issues](https://github.com/YmidOrtega/Skene/issues) and pull requests
are welcome, in English or Spanish. The code is written in Spanish, names included.

- **A bug**: your GNOME version, graphics card, `skene estado` and `journalctl --user -u skene -n 50`. Look it over
  first: it may name your folders.
- **A change**: run `cargo test` and the script below that walks through what you touched.
- **Most useful now**: someone with AMD or Intel graphics, and someone with two monitors.

Running `./scripts/instalar.sh` again installs your version; log out and back in to see changes to the extension.

## Test it

`cargo test` covers the program. `pruebas/aislado.sh <folder> <script>` starts an invisible GNOME, with its own
settings and fake speakers and microphone, and runs the real engine in it:

| Script | Walks through |
|---|---|
| `fondo.sh` | A scene, end to end |
| `video.sh` | Videos that move, stop and come back |
| `carrusel.sh` | The carousel, with a virtual keyboard |
| `iris.sh` | Opening, changing selection, pointer gestures and reduced motion |
| `opciones.sh` | Every option in Iris, with mouse and keyboard, measuring the silence |
| `taller.sh` | A scene's settings: live, remembered and back to the author's |
| `buscar.sh` | The way to the Workshop, and the carousel stopping at what just arrived |
| `eliminar.sh` | The question before deleting; with `BORRA=<id>`, it deletes that one for real |
| `sentidos.sh` | Sound, music and mouse (needs a `ritmo.wav` with noise) |
| `mosaico.sh` | Freezing under tiled windows |
| `telon.sh` | Your GNOME picture never showing through |
| `relevo.sh` | The previous wallpaper never flashing back, frame by frame |
| `mismo.sh` | Changing scenes in the same engine without freezing GNOME, and recovering when one crashes it |
| `apertura.sh` | Shortcut to every card on screen, in milliseconds |
| `sostenida.sh` | An arrow held through the whole library without a slow frame |
| `rota.sh` | The timer, behind your back (needs `--features prisa`) |
| `versiones.sh` | The essentials, on any GNOME from 45 to 51 |
| `fantasma.sh` | Switching in a hurry, leaving no engine behind |
| `terco.sh` | Reopening the engine when its window never arrives |

They name specific Workshop wallpapers by number: change them for ones you have.

## License

Copyright © 2026 Ymid Ortega. [GPL-3.0](LICENSE): use it, study it, change it and share it. If you hand out a
changed version, hand out its code too, under the same terms.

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
