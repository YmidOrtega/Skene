# Skene's service in Rattle

The same service, written in another language: [Rattle](https://github.com/anthropics/rattle), a relative of Rust
whose compiler checks mathematical proofs about the program. It was an experiment, done on 22 December 2026, and this
page is the record of it: what was proved, how we know, what it cost and whether it is worth it.

`main` stays in Rust, and is the one to install. The GNOME extension is the same in both: GNOME only takes JavaScript.

## In short

- It works: the service runs in Rattle and passed the same six walks through an isolated GNOME as the Rust one.
- **The whole service is proved free of undefined behaviour**, and the two decisions Skene takes alone are proved to
  follow their rules for every possible input.
- It does not make Skene faster in any way you would notice. The engine and GNOME do the heavy work, not the service.
- It should not go into `main`: whoever wanted to compile Skene would first have to build the compiler, and Rattle is
  a preview without maintenance.

## What is proved

**The whole service** (`//:skene`) has no undefined behaviour: no bad memory access, whatever it reads from Steam,
PipeWire, systemd or X11. No axioms were added. It can still panic or do the wrong thing.

**`decision`** does what its clauses say. Each one is a line in [`decision/src/lib.rt`](decision/src/lib.rt):

| Clause | In words |
|---|---|
| `nunca_antes` | The wallpaper never changes before its time |
| `si_lo_miras_espera` | In plain view, it also waits out the grace period |
| `nunca_a_pantalla_completa` | Never over a full-screen window |
| `nunca_en_pausa` | Never while paused |
| `nunca_sin_verlo` | Never before you have seen the current one |
| `tapado_no_espera` | Due, covered, seen and not paused: it does change |
| `siempre_uno_que_sirve` | The shuffle only picks one that can be used |
| `no_repite_si_quedan` | It never repeats while others are left |
| `solo_se_rinde_sin_nada` | It gives up only when there is nothing to pick |

## The evidence

**A proof that accepts everything proves nothing**, so ten copies of `decision` were broken on purpose, one mistake
each. The compiler refused all ten:

| Broken copy | The mistake |
|---|---|
| `antes` | Changes one millisecond early |
| `pausa` | Forgets the pause |
| `sin_ver` | Forgets to check that you saw it |
| `gracia` | Counts the grace period from the wrong moment |
| `pantalla` | Forgets the full screen |
| `tarde` | Makes a covered wallpaper wait anyway |
| `cuenta` | Counts every other wallpaper |
| `repite` | Repeats when only one is left |
| `se_rinde` | Gives up when it could start over |
| `fuera` | Returns a position outside the list |

**It found a real gap.** Proving the call that creates a pipe (`tubo`, in `src/sistema.rt`) failed until the code
checked something nobody had thought of: Linux takes no path over 4096 bytes. The same proof needed a small induction,
in [`proofs/Lib.antt`](proofs/Lib.antt), because the library says "ends at its only zero" in two different ways.

**The hand-written JSON reader** agreed with Python's on 117 real files. That is a test, not a proof.

## What is not proved

- That the rest of the service hands `decision` the right facts.
- That systemd, bubblewrap, Proton or Wallpaper Engine do their part.
- That the sandbox hides what it should. If Rattle ever earned a place in Skene, it would be there: a small, delicate
  piece where "it is proved that it cannot see your files" would mean something.
- Anything about builds made with `rattle build --unproved`: Rattle itself gives no guarantee for those.

## What had to change

- **Rattle can't start a process**, so systemd does it, asked over D-Bus (`bus.rs`, `programas.rs`). It freezes and
  closes the whole engine at once, with no search through `/proc`.
- **There are no crates**, so JSON (`json.rs`) and the two X11 messages that move the pointer (`raton.rs`) are written
  by hand.

## Measured

i5-14400F, December 2026. Medians, two runs in an isolated GNOME 50.

| | Rust, `main` | This code, rustc | This code, Rattle |
|---|---|---|---|
| Executable | 714 KB, needs libc | 535 KB, needs libc | 626 KB, static |
| Starts (`skene ayuda`) | 0.58 ms | 0.58 ms | 0.26 ms |
| Resident memory, idle | 2.7 MB | 2.5 MB | 0.7 MB |
| Private memory, idle | 0.1 MB | 0.6 MB | 0.6 MB |
| Private memory, after 12 changes | 1.1 MB | 1.2 MB | 1.9 MB |
| `pon` answers | 33 ms | 168 ms | 177 ms |
| Compiles after a change | 6 s | | under 1 s; 12 s with the proofs |

The middle column is there to be fair: it tells what comes from the language and what from the rewrite. The slower
`pon` comes from going through systemd, not from Rattle, and the smaller executable mostly from having no crates.

## Build

Build Rattle from its source first. Its guide says 4 to 6 hours with 12 cores; here it took 2 h 17 min with 12 of 16
threads, and the result takes 19 GB. Then link your copy as `rattle-src` and:

```sh
bazel build //:skene.o3     # proves and compiles
rust/compilar.sh salida     # the same source with rustc, clauses removed
```

The installed service would also need `Environment=SKENE_UNIDAD=skene.service`, so that the engine closes with it.

This branch started from `main` at `ccc4281`. What came later to `main` is not here.
