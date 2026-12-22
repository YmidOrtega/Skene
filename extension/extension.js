// Skene, el brazo de GNOME.
//
// El motor (Wallpaper Engine o el de videos) dibuja en una ventana. Aquí esa ventana se vuelve
// invisible y su imagen se pinta DENTRO del fondo de GNOME: por eso los íconos,
// el clic derecho y la vista de actividades siguen como siempre.
//
// Además avisa al servicio (`skene.sock`) cuándo el fondo está tapado, para
// que el motor se congele y no gaste nada.

import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';

import {Extension, InjectionManager} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Background from 'resource:///org/gnome/shell/ui/background.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {Carrusel} from './carrusel.js';
import {Raton} from './raton.js';

Gio._promisify(Gio.SocketClient.prototype, 'connect_async');
Gio._promisify(Gio.OutputStream.prototype, 'write_bytes_async');
Gio._promisify(Gio.OutputStream.prototype, 'splice_async');

const NOMBRE = 'skene-fondo';
const STEAM = 'steam_app_431960';
// El motor tarda un instante en pintar su primer cuadro: antes es negro.
const ESPERA_MS = 700;
const APARECER_MS = 900;
const CALMA_MS = 250;
const ESTRENO_MS = 4000;

export default class Skene extends Extension {
    enable() {
        this._ventana = null;      // la del motor, ya adoptada
        this._propias = [];        // señales de esa ventana y su actor
        this._miradas = new Map(); // ventanas recién creadas, aún sin título
        this._copias = new Set();
        this._senales = [];
        this._relojes = new Map();
        this._visto = null;
        this._asomado = false;

        this._inyecciones = new InjectionManager();
        const yo = this;
        this._inyecciones.overrideMethod(Background.BackgroundManager.prototype,
            '_createBackgroundActor', original => function (...args) {
                const actor = original.apply(this, args);
                yo._colgar(actor);
                return actor;
            });

        // Mutter da por «pantalla completa» a toda ventana que mide lo mismo que
        // el monitor. Sin esto se esconde la barra y Caffeine no deja dormir.
        // Como Mutter ya no ve cambios, los anuncia `_pensar`.
        global.display.get_monitor_in_fullscreen = i => this._llenos().has(i);
        this._antes = '';

        this._oir(global.display, 'window-created', (_d, v) => this._mirar(v));
        this._oir(global.display, 'notify::focus-window', () => this._soltarFoco());
        this._oir(global.display, 'in-fullscreen-changed', () => this._pensar());
        this._oir(global.window_manager, 'size-changed', () => this._pensar());
        this._oir(global.window_manager, 'minimize', () => this._pensar());
        this._oir(global.window_manager, 'unminimize', () => this._pensar());
        this._oir(global.window_manager, 'map', () => this._pensar());
        this._oir(global.window_manager, 'destroy', () => this._pensar());
        this._oir(global.workspace_manager, 'active-workspace-changed', () => this._pensar());
        this._oir(Main.overview, 'showing', () => this._pensar());
        this._oir(Main.overview, 'hidden', () => this._pensar());
        this._oir(Main.sessionMode, 'updated', () => this._pensar());
        this._oir(Main.layoutManager, 'monitors-changed', () => this._acomodar());

        for (const actor of global.get_window_actors())
            this._mirar(actor.meta_window);
        // Rehace los fondos que ya existían, ahora con sitio para la copia.
        Main.layoutManager._updateBackgrounds();
        this._carrusel = new Carrusel(this);
        this._raton = new Raton((x, y) => this._libre(x, y));
        // `gnome-extensions info` solo dice ACTIVE cuando enable() termina.
        this._luego('saludo', 500, () => this._decir('hola'));
    }

    // Vive también en la pantalla de bloqueo (unlock-dialog) para no soltar la
    // ventana cada vez que bloqueas: ahí solo congela el motor.
    disable() {
        this._raton.destroy();
        this._raton = null;
        this._carrusel.destroy();
        this._carrusel = null;
        this._decir('adios');
        for (const id of this._relojes.values())
            GLib.source_remove(id);
        this._relojes.clear();
        for (const [objeto, id] of this._senales)
            objeto.disconnect(id);
        this._senales = [];
        for (const [v, ids] of this._miradas)
            ids.forEach(id => v.disconnect(id));
        this._miradas.clear();
        this._inyecciones.clear();
        this._inyecciones = null;
        delete global.display.get_monitor_in_fullscreen;
        this._devolver();
        for (const copia of [...this._copias])
            copia.destroy();
        this._copias.clear();
    }

    _oir(objeto, senal, f) {
        this._senales.push([objeto, objeto.connect(senal, f)]);
    }

    _luego(nombre, ms, f) {
        const previo = this._relojes.get(nombre);
        if (previo)
            GLib.source_remove(previo);
        this._relojes.set(nombre, GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            this._relojes.delete(nombre);
            f();
            return GLib.SOURCE_REMOVE;
        }));
    }

    // ------------------------------------------------------------- la ventana

    _mirar(v) {
        if (this._adoptar(v) || this._miradas.has(v))
            return;
        const probar = () => {
            if (this._adoptar(v))
                this._olvidar(v);
        };
        this._miradas.set(v, [
            v.connect('notify::title', probar),
            v.connect('notify::wm-class', probar),
            v.connect('shown', probar),
            v.connect('unmanaged', () => this._olvidar(v)),
        ]);
    }

    _olvidar(v) {
        this._miradas.get(v)?.forEach(id => v.disconnect(id));
        this._miradas.delete(v);
    }

    _adoptar(v) {
        const actor = v.get_compositor_private();
        const clase = v.get_wm_class();
        // Los videos se reconocen por la clase; las escenas, por el título.
        if (!actor || (clase !== NOMBRE && (clase !== STEAM || v.get_title() !== NOMBRE)))
            return false;
        if (this._ventana === v)
            return true;
        this._devolver();
        this._ventana = v;
        this._nacio = GLib.get_monotonic_time() / 1000;

        this._esconder();
        this._propias = [
            [v, v.connect('unmanaged', () => this._perder(v))],
            [v, v.connect('size-changed', () => this._acomodar())],
            [v, v.connect('position-changed', () => this._acomodar())],
            [v, v.connect('raised', () => v.lower())],
            [v, v.connect('notify::minimized', () => v.minimized && v.unminimize())],
            [actor, actor.connect('notify::opacity', () => this._esconder())],
            [actor, actor.connect('child-added', () => this._esconder())],
        ];
        this._soltarFoco();
        this._acomodar();
        this._luego('aparecer', ESPERA_MS, () => {
            for (const copia of this._copias)
                this._mostrar(copia);
        });
        this._visto = null;
        this._pensar();
        global.display.emit('in-fullscreen-changed');
        return true;
    }

    // Transparente y sin recibir clics, pero viva: si no se pintara, el motor
    // dejaría de dibujar.
    _esconder() {
        const v = this._ventana;
        const actor = v?.get_compositor_private();
        if (!actor)
            return;
        if (v.get_window_type() !== Meta.WindowType.DESKTOP)
            v.set_type(Meta.WindowType.DESKTOP);
        if (!v.is_on_all_workspaces())
            v.stick();
        if (actor.opacity !== 0) {
            actor.remove_all_transitions();
            actor.opacity = 0;
        }
        const sordo = a => {
            a.reactive = false;
            a.get_children().forEach(sordo);
        };
        sordo(actor);
        v.lower();
    }

    _acomodar() {
        const v = this._ventana;
        const m = Main.layoutManager.primaryMonitor;
        if (!v || !m)
            return;
        const r = v.get_frame_rect();
        if (r.x !== m.x || r.y !== m.y)
            v.move_frame(true, m.x, m.y);
        this._esconder();
    }

    _perder(v) {
        if (this._ventana !== v)
            return;
        this._propias = [];
        this._ventana = null;
        this._raton?.seguir(false);
        for (const copia of this._copias) {
            copia.remove_all_transitions();
            copia.opacity = 0;
            copia.source = null;
        }
    }

    // Al apagar la extensión la ventana vuelve a ser una ventana.
    _devolver() {
        const v = this._ventana;
        if (!v)
            return;
        for (const [objeto, id] of this._propias)
            objeto.disconnect(id);
        this._perder(v);
        const actor = v.get_compositor_private();
        if (actor) {
            v.set_type(Meta.WindowType.NORMAL);
            v.unstick();
            actor.opacity = 255;
            const oyente = a => {
                a.reactive = true;
                a.get_children().forEach(oyente);
            };
            oyente(actor);
        }
    }

    _soltarFoco() {
        if (!this._ventana || global.display.focus_window !== this._ventana)
            return;
        this._luego('foco', 0, () => {
            if (!this._ventana || global.display.focus_window !== this._ventana)
                return;
            const hora = global.display.get_current_time_roundtrip();
            const espacio = global.workspace_manager.get_active_workspace();
            const otra = global.display.get_tab_list(Meta.TabList.NORMAL, espacio)
                .find(w => w !== this._ventana && !w.minimized);
            if (otra)
                otra.focus(hora);
            else
                global.display.unset_input_focus(hora);
        });
    }

    // --------------------------------------------------------------- la copia

    _colgar(fondo) {
        const copia = new Clutter.Clone({opacity: 0, reactive: false});
        copia.add_constraint(new Clutter.BindConstraint({
            source: fondo,
            coordinate: Clutter.BindCoordinate.SIZE,
        }));
        copia.connect('destroy', () => this._copias.delete(copia));
        this._copias.add(copia);
        fondo.add_child(copia);
        // Un fondo que nace con el motor ya pintando no necesita aparecer.
        if (this._ventana && !this._relojes.has('aparecer')) {
            copia.source = this._ventana.get_compositor_private();
            copia.opacity = this._asomado ? 0 : 255;
        }
    }

    _mostrar(copia) {
        copia.source = this._ventana?.get_compositor_private() ?? null;
        copia.ease({
            opacity: this._asomado ? 0 : 255,
            duration: APARECER_MS,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
        });
    }

    // ------------------------------------------------------------ ¿se ve algo?

    _pensar() {
        this._luego('pensar', CALMA_MS, () => {
            const llenos = [...this._llenos()].sort().join();
            if (llenos !== this._antes) {
                this._antes = llenos;
                global.display.emit('in-fullscreen-changed');
            }
            if (!this._ventana)
                return;
            const visto = this._seVe();
            if (visto === this._visto)
                return;
            // Congelado antes de su primer cuadro, se quedaría en negro.
            const falta = this._nacio + ESTRENO_MS - GLib.get_monotonic_time() / 1000;
            if (!visto && falta > 0) {
                this._luego('estreno', falta, () => this._pensar());
                return;
            }
            this._visto = visto;
            // Los videos son de Wayland y no miran el ratón.
            this._raton.seguir(visto &&
                this._ventana.get_client_type() === Meta.WindowClientType.X11);
            this._decir(`visto ${visto ? 1 : 0}`);
        });
    }

    // Las que tienes a la vista en este espacio. Las de escritorio no cuentan:
    // los íconos (DING) viven en una maximizada y transparente.
    _ventanas() {
        return global.workspace_manager.get_active_workspace().list_windows()
            .filter(v => v !== this._ventana && !v.minimized &&
                v.get_window_type() !== Meta.WindowType.DESKTOP);
    }

    // ¿Ese punto es escritorio? Encima de tus ventanas el fondo no se entera.
    _libre(x, y) {
        return !this._ventanas().some(v => {
            const r = v.get_frame_rect();
            return x >= r.x && y >= r.y && x < r.x + r.width && y < r.y + r.height;
        });
    }

    _llenos() {
        return new Set(this._ventanas().filter(v => v.is_fullscreen()).map(v => v.get_monitor()));
    }

    _seVe() {
        if (Main.sessionMode.isLocked)
            return false;
        if (Main.overview.visible)
            return true;
        const tapados = new Set(this._ventanas()
            .filter(v => v.is_fullscreen() || v.is_maximized())
            .map(v => v.get_monitor()));
        return Main.layoutManager.monitors.some(m => !tapados.has(m.index));
    }

    // Mientras te asomas a una imagen en el carrusel, el animado se aparta.
    asomar(si) {
        if (this._asomado === si)
            return;
        this._asomado = si;
        for (const copia of this._copias) {
            if (copia.source && !this._relojes.has('aparecer')) {
                copia.remove_all_transitions();
                copia.opacity = si ? 0 : 255;
            }
        }
    }

    // ------------------------------------------------------------- el servicio

    _decir(texto) {
        this.pedir(texto).catch(e => {
            // Sin servicio no hay a quién avisar: se dirá en la próxima.
            this._visto = null;
            console.debug(`skene: ${e.message}`);
        });
    }

    // Una línea de ida; la respuesta empieza por «bien» o «mal».
    async pedir(texto) {
        const camino = GLib.build_filenamev([GLib.get_user_runtime_dir(), 'skene.sock']);
        const cliente = new Gio.SocketClient({timeout: 60});
        const conexion = await cliente.connect_async(Gio.UnixSocketAddress.new(camino), null);
        await conexion.get_output_stream().write_bytes_async(
            new GLib.Bytes(`${texto}\n`), GLib.PRIORITY_DEFAULT, null);
        const todo = Gio.MemoryOutputStream.new_resizable();
        await todo.splice_async(conexion.get_input_stream(),
            Gio.OutputStreamSpliceFlags.CLOSE_SOURCE | Gio.OutputStreamSpliceFlags.CLOSE_TARGET,
            GLib.PRIORITY_DEFAULT, null);
        const dicho = new TextDecoder().decode(todo.steal_as_bytes().toArray()).trimEnd();
        const corte = dicho.search(/\s|$/);
        if (dicho.slice(0, corte) !== 'bien')
            throw new Error(dicho.slice(corte + 1) || 'el servicio no respondió');
        return dicho.slice(corte + 1);
    }
}
