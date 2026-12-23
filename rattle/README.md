# Skene's service in Rattle

An experiment: the same service, written for [Rattle](https://github.com/anthropics/rattle), a Rust-like language whose compiler checks proofs. The GNOME extension is unchanged. `main` stays in Rust, and is the one to install.

## What is proved

- **The whole service** has no undefined behaviour: no bad memory access, whatever it reads from Steam, PipeWire, systemd or X11. No axioms. It can still panic or do the wrong thing.
- **`decision`** does what its clauses say, for every input. The wallpaper never changes before its time, while paused, over a full-screen window, or before you have seen it; in plain view it also waits out a grace period. The shuffle never picks one that can't be used, and never repeats while others are left.

Ten broken copies of `decision` were all refused. Nothing proves that the rest of the service passes `decision` the right facts, nor that systemd, bubblewrap or Wallpaper Engine do their part.

## What had to change

- **Rattle can't start a process**, so systemd does it, asked over D-Bus (`bus.rs`, `programas.rs`). It freezes and closes the whole engine at once, with no search through `/proc`.
- **There are no crates**, so JSON (`json.rs`) and the two X11 messages that move the pointer (`raton.rs`) are written by hand.
- **`mknod` had to be proved**, and that found a missing check: Linux takes no path over 4096 bytes.

## Measured

i5-14400F, December 2026. Medians, two runs in an isolated GNOME 50.

| | Rust, `main` | This code, rustc | This code, Rattle |
|---|---|---|---|
| Executable | 714 KB, needs libc | 535 KB, needs libc | 626 KB, static |
| Starts (`skene ayuda`) | 0.58 ms | 0.58 ms | 0.26 ms |
| Resident memory, idle | 2.7 MB | 2.5 MB | 0.7 MB |
| Private memory, after 12 changes | 1.1 MB | 1.2 MB | 1.9 MB |
| `pon` answers | 33 ms | 168 ms | 177 ms |

The slower `pon` comes from going through systemd, not from the language.

## Build

Build Rattle from its source first, which took 2 h 17 min here. Then link your copy as `rattle-src` and:

```sh
bazel build //:skene.o3     # proves and compiles
rust/compilar.sh salida     # the same source with rustc, clauses removed
```

The installed service would also need `Environment=SKENE_UNIDAD=skene.service`, so that the engine closes with it.
