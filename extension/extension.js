// El motor (Wallpaper Engine o el de videos) dibuja en una ventana. Aquí esa ventana se vuelve
// invisible y su imagen se pinta DENTRO del fondo de GNOME: por eso los íconos,
// el clic derecho y la vista de actividades siguen como siempre.

import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import St from 'gi://St';

import {Extension, InjectionManager} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Background from 'resource:///org/gnome/shell/ui/background.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {ATAJO, Carrusel} from './carrusel.js';
import {Raton} from './raton.js';
import {pedir} from './servicio.js';
import {HIJO_NUEVO, Retrato, disimular, maximizada, ponerTipo, videoSinClase} from './versiones.js';

const NOMBRE = 'skene-fondo';
const STEAM = 'steam_app_431960';
const ESPERA_MS = 6000;
const CARGA_MS = 100;
const TRAZOS = 3;
const APARECER_MS = 300;
const RETRATO_MS = 1000;
const TELON_MS = 250;
const RELEVO_MS = 1500;
const CALMA_MS = 250;
const ESTRENO_MS = 4000;
const SIN_FOCO_MS = 250;
// Con menos escritorio que esto a la vista (los huecos entre ventanas en
// mosaico), el fondo se da por tapado.
const RENDIJA = 0.08;

function destapado(area, marcos) {
    const cortes = (ini, fin, lado) => [...new Set([ini, fin, ...marcos.flatMap(m => lado(m))
        .map(c => Math.min(fin, Math.max(ini, c)))])].sort((a, b) => a - b);
    const xs = cortes(area.x, area.x + area.width, m => [m.x, m.x + m.width]);
    const ys = cortes(area.y, area.y + area.height, m => [m.y, m.y + m.height]);
    let libre = 0;
    for (let i = 1; i < xs.length; i++) {
        for (let j = 1; j < ys.length; j++) {
            if (!marcos.some(m => m.x <= xs[i - 1] && m.x + m.width >= xs[i] &&
                m.y <= ys[j - 1] && m.y + m.height >= ys[j]))
                libre += (xs[i] - xs[i - 1]) * (ys[j] - ys[j - 1]);
        }
    }
    return libre / (area.width * area.height);
}

const filtrada = actor => {
    for (let a = actor.get_parent(); a; a = a.get_parent()) {
        if (a.get_effects().length)
            return true;
    }
    return false;
};

export default class Skene extends Extension {
    enable() {
        this._ventana = null;
        this._propias = [];
        this._miradas = new Map();
        this._seguidas = new Map();
        this._copias = new Set();
        this._telones = new Set();
        this._fotos = new Set();
        this._retrato = null;
        this._senales = [];
        this._relojes = new Map();
        this._visto = null;
        this._foco = global.display.focus_window;
        this._sinFoco = 0;

        this._estado = Gio.File.new_for_path(
            GLib.build_filenamev([GLib.get_user_state_dir(), 'skene']));
        GLib.mkdir_with_parents(this._estado.get_path(), 0o700);
        this._tapado = !!this._ajuste('fondo');
        try {
            this._vigia = this._estado.monitor_directory(Gio.FileMonitorFlags.WATCH_MOVES, null);
            this._vigia.connect('changed', () => this._luego('ajustes', TELON_MS, () => {
                this.tapar();
                this._carrusel.atajo(this._ajuste('atajo') || ATAJO);
            }));
        } catch (e) {
            // El sistema los reparte contados: sin él, los ajustes esperan al próximo inicio.
            console.warn(`skene: sin vigía de ajustes: ${e.message}`);
        }

        this._interfaz = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
        this._oir(this._interfaz, 'changed::enable-animations', () => this._pensar());
        this._energia = Gio.PowerProfileMonitor.dup_default();
        this._oir(this._energia, 'notify::power-saver-enabled', () => this._pensar());

        this._inyecciones = new InjectionManager();
        const yo = this;
        this._inyecciones.overrideMethod(Background.BackgroundManager.prototype,
            '_createBackgroundActor', original => function (...args) {
                const actor = original.apply(this, args);
                yo._colgar(actor);
                return actor;
            });
        // GNOME funde la imagen nueva sobre la vieja durante un segundo. Si acabas de
        // elegir, la vieja ya no pinta nada: se cambia de golpe, detrás del carrusel.
        this._inyecciones.overrideMethod(Background.BackgroundManager.prototype,
            '_swapBackgroundActor', original => function () {
                const vieja = this.backgroundActor;
                original.call(this);
                if (yo._alRelevar) {
                    vieja.destroy();
                    yo._alRelevar(this);
                }
            });

        disimular(this._inyecciones, v => v === this._ventana);

        // Mutter da por «pantalla completa» a toda ventana que mide lo mismo que
        // el monitor. Sin esto se esconde la barra y Caffeine no deja dormir.
        // Como Mutter ya no ve cambios, los anuncia `_pensar`.
        global.display.get_monitor_in_fullscreen = i => this._llenos().has(i);
        this._antes = '';

        this._oir(global.display, 'window-created', (_d, v) => {
            this._mirar(v);
            this._seguir(v);
        });
        this._oir(global.display, 'notify::focus-window', () => this._soltarFoco());
        this._oir(global.display, 'in-fullscreen-changed', () => this._pensar());
        this._oir(global.window_manager, 'size-changed', () => this._pensar());
        this._oir(global.window_manager, 'minimize', () => this._pensar());
        this._oir(global.window_manager, 'unminimize', () => this._pensar());
        this._oir(global.window_manager, 'map', () => this._pensar());
        this._oir(global.window_manager, 'destroy', () => this._pensar());
        this._oir(global.workspace_manager, 'active-workspace-changed', () => this._pensar());
        this._oir(global.workspace_manager, 'showing-desktop-changed', () => this._pensar());
        this._oir(Main.overview, 'showing', () => this._pensar());
        this._oir(Main.overview, 'hidden', () => this._pensar());
        this._oir(Main.sessionMode, 'updated', () => this._pensar());
        if (Main.screenShield)
            this._oir(Main.screenShield, 'active-changed', () => this._pensar());
        this._oir(Main.layoutManager, 'monitors-changed', () => {
            this._soltarFotos();
            this._acomodar();
        });

        for (const actor of global.get_window_actors()) {
            this._mirar(actor.meta_window);
            this._seguir(actor.meta_window);
        }
        Main.layoutManager._updateBackgrounds();
        this._vestir(global.stage);
        this._carrusel = new Carrusel(this);
        this._carrusel.atajo(this._ajuste('atajo') || ATAJO);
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
        for (const [v, ids] of this._seguidas)
            ids.forEach(id => v.disconnect(id));
        this._seguidas.clear();
        for (const [v, ids] of this._miradas)
            ids.forEach(id => v.disconnect(id));
        this._miradas.clear();
        this._foco = null;
        this._alRelevar = null;
        this._inyecciones.clear();
        this._inyecciones = null;
        this._vigia?.cancel();
        this._vigia = null;
        this._interfaz = null;
        this._energia = null;
        delete global.display.get_monitor_in_fullscreen;
        this._tapado = false;
        this._devolver();
        this._soltarFotos();
        for (const copia of [...this._copias])
            copia.destroy();
        this._copias.clear();
        for (const telon of [...this._telones])
            telon.destroy();
        this._telones.clear();
    }

    _oir(objeto, senal, f) {
        this._senales.push([objeto, objeto.connect(senal, f)]);
    }

    _soltar(nombre) {
        const previo = this._relojes.get(nombre);
        if (previo)
            GLib.source_remove(previo);
        this._relojes.delete(nombre);
    }

    _luego(nombre, ms, f) {
        this._soltar(nombre);
        this._relojes.set(nombre, GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            this._relojes.delete(nombre);
            f();
            return GLib.SOURCE_REMOVE;
        }));
    }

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

    _seguir(v) {
        this._seguidas.set(v, [
            v.connect('size-changed', () => this._pensar()),
            v.connect('position-changed', () => this._pensar()),
            v.connect('unmanaged', () => {
                this._seguidas.get(v)?.forEach(id => v.disconnect(id));
                this._seguidas.delete(v);
            }),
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
        if (!actor || (clase !== NOMBRE && !videoSinClase(v, NOMBRE) &&
            (clase !== STEAM || v.get_title() !== NOMBRE)))
            return false;
        if (this._ventana === v)
            return true;
        this._devolver();
        // GNOME suelta el foco un instante antes de que nazca una ventana: solo si
        // llevaba rato suelto es que no lo tenía nadie.
        if (!global.display.focus_window &&
            GLib.get_monotonic_time() / 1000 - this._sinFoco > SIN_FOCO_MS)
            this._foco = null;
        this._ventana = v;
        this._nacio = GLib.get_monotonic_time() / 1000;

        this._esconder();
        this._propias = [
            [v, v.connect('unmanaging', () => this._fotografiar())],
            [v, v.connect('unmanaged', () => this._perder(v))],
            [v, v.connect('size-changed', () => this._acomodar())],
            [v, v.connect('position-changed', () => this._acomodar())],
            [v, v.connect('raised', () => v.lower())],
            [v, v.connect('notify::minimized', () => v.minimized && v.unminimize())],
            [actor, actor.connect('notify::opacity', () => this._esconder())],
            [actor, actor.connect(HIJO_NUEVO, () => this._esconder())],
        ];
        this._soltarFoco();
        this._acomodar();
        this._asomado = false;
        this._luego('aparecer', ESPERA_MS, () => this._asomar());
        // La ventana se ensucia al nacer, calla mientras el motor carga y vuelve a
        // ensuciarse cuando ya dibuja: ahí se muestra, ni antes en negro ni después.
        let trazos = 0;
        const espia = [actor, actor.connect('damaged', () => {
            if (GLib.get_monotonic_time() / 1000 - this._nacio < CARGA_MS || ++trazos < TRAZOS)
                return;
            actor.disconnect(espia[1]);
            this._propias.splice(this._propias.indexOf(espia), 1);
            this._luego('aparecer', 0, () => this._asomar());
        })];
        this._propias.push(espia);
        // Casi invisible, pero presente: GNOME no le da turnos a lo que no pinta.
        for (const copia of this._copias) {
            this._surtir(copia);
            this._encajar(copia);
            copia.opacity = 1;
        }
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
        ponerTipo(v, Meta.WindowType.DESKTOP);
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
        for (const copia of this._copias)
            this._encajar(copia);
    }

    _perder(v) {
        if (this._ventana !== v)
            return;
        this._propias = [];
        this._ventana = null;
        this._despedida = this._retrato = null;
        this._soltar('retrato');
        this._raton?.seguir(false);
        if (!this._vigia)
            this._luego('ajustes', TELON_MS, () => this.tapar());
        for (const copia of this._copias) {
            copia.remove_all_transitions();
            copia.opacity = 0;
            copia.source = copia.content = null;
        }
    }

    // El motor se cierra antes de abrir el siguiente: su último cuadro se queda
    // puesto hasta que el nuevo ya dibuja.
    _fotografiar() {
        if (!this._tapado || !this._asomado)
            return;
        try {
            const {width, height} = this._ventana.get_frame_rect();
            const foto = new Retrato(width, height);
            if (!foto.tomar(this._ventana.get_compositor_private()))
                return;
            this._soltarFotos();
            for (const copia of this._copias) {
                const actor = new Clutter.Actor({
                    content: foto.contenido, x: copia.x, y: copia.y,
                    width: copia.width, height: copia.height});
                actor.set_clip(...copia.get_clip());
                actor.connect('destroy', () => this._fotos.delete(actor));
                this._fotos.add(actor);
                copia.get_parent().insert_child_below(actor, copia);
            }
        } catch (e) {
            console.debug(`skene: sin último cuadro: ${e.message}`);
        }
    }

    _soltarFotos() {
        for (const foto of [...this._fotos])
            foto.destroy();
    }

    _devolver() {
        const v = this._ventana;
        if (!v)
            return;
        for (const [objeto, id] of this._propias)
            objeto.disconnect(id);
        this._perder(v);
        const actor = v.get_compositor_private();
        if (actor) {
            ponerTipo(v, Meta.WindowType.NORMAL);
            v.unstick();
            actor.opacity = 255;
            const oyente = a => {
                a.reactive = true;
                a.get_children().forEach(oyente);
            };
            oyente(actor);
        }
    }

    // El foco vuelve a donde estaba, aunque fuera el escritorio: dárselo al último
    // programa lo activaría sin que nadie lo pidiera.
    _soltarFoco() {
        const foco = global.display.focus_window;
        if (!this._ventana || foco !== this._ventana) {
            if (foco)
                this._foco = foco;
            else
                this._sinFoco = GLib.get_monotonic_time() / 1000;
            return;
        }
        this._luego('foco', 0, () => {
            if (!this._ventana || global.display.focus_window !== this._ventana)
                return;
            const hora = global.display.get_current_time_roundtrip();
            const espacio = global.workspace_manager.get_active_workspace();
            const sirve = w => w !== this._ventana && !w.minimized &&
                w.located_on_workspace(espacio) && w.showing_on_its_workspace();
            // Sin `_foco` no había nadie; si ya se cerró, sigue el último que usaste.
            const vive = this._foco && this._seguidas.has(this._foco);
            const otra = !this._foco || (vive && sirve(this._foco))
                ? this._foco
                : global.display.get_tab_list(Meta.TabList.NORMAL, espacio).find(sirve);
            if (otra)
                otra.focus(hora);
            else
                global.display.unset_input_focus(hora);
        });
    }

    // Otras extensiones (Blur my Shell en Actividades y el dock) tienen sus
    // propios fondos, a veces de antes de que Skene llegara.
    _vestir(actor) {
        if (actor instanceof Meta.BackgroundActor) {
            if (!actor.get_children().some(a => this._copias.has(a)))
                this._colgar(actor);
            return;
        }
        actor.get_children().forEach(a => this._vestir(a));
    }

    _colgar(fondo) {
        const telon = new St.Widget({
            style: 'background-color: #000;', opacity: this._tapado ? 255 : 0});
        telon.add_constraint(new Clutter.BindConstraint({
            source: fondo, coordinate: Clutter.BindCoordinate.SIZE}));
        telon.connect('destroy', () => this._telones.delete(telon));
        this._telones.add(telon);
        fondo.add_child(telon);
        const copia = new Clutter.Clone({opacity: 0, reactive: false});
        copia.connect('destroy', () => this._copias.delete(copia));
        this._copias.add(copia);
        fondo.add_child(copia);
        fondo.connect('notify::size', () => this._encajar(copia));
        if (this._ventana && this._ventana !== this._despedida && this._asomado) {
            this._surtir(copia);
            this._encajar(copia);
            copia.opacity = 255;
        }
    }

    _encajar(copia) {
        const fondo = this._copias.has(copia) && copia.get_parent();
        const r = this._ventana?.get_frame_rect();
        if (!fondo || !r?.width || !r.height)
            return;
        const k = Math.max(fondo.width / r.width, fondo.height / r.height);
        const [ancho, alto] = [r.width * k, r.height * k];
        const [x, y] = [(ancho - fondo.width) / 2, (alto - fondo.height) / 2];
        copia.set_size(ancho, alto);
        copia.set_position(-x, -y);
        copia.set_clip(x, y, fondo.width, fondo.height);
    }

    _asomar() {
        const v = this._ventana;
        if (this._asomado || !v)
            return;
        this._asomado = true;
        const m = Main.layoutManager.primaryMonitor;
        const r = v.get_frame_rect();
        // Algunos GStreamer se quedan en su medida de fábrica: el video saldría
        // borroso o en una esquina. No oyen si se les pide antes de verse.
        if (m && r.width === 320 && r.height === 240)
            v.move_resize_frame(false, m.x, m.y, m.width, m.height);
        if (v === this._despedida)
            return;
        this._retratar();
        for (const copia of this._copias)
            this._mostrar(copia);
    }

    // Un fondo que pasa por un filtro (la barra y el dock de Blur my Shell) lo rehace
    // entero con cada cuadro. Difuminado, le basta un retrato por segundo.
    _retratar() {
        this._luego('retrato', RETRATO_MS, () => this._retratar());
        const filtradas = [...this._copias].filter(c => c.mapped && filtrada(c));
        if (!filtradas.length || (this._retrato && this._visto !== '1'))
            return;
        try {
            const {width, height} = this._ventana.get_frame_rect();
            const retrato = this._retrato ?? new Retrato(width >> 2, height >> 2);
            if (retrato.tomar(this._ventana.get_compositor_private()))
                this._retrato = retrato;
        } catch (e) {
            console.debug(`skene: sin retrato: ${e.message}`);
            this._soltar('retrato');
        }
        filtradas.forEach(c => this._surtir(c));
    }

    _surtir(copia) {
        const retrato = filtrada(copia) ? this._retrato?.contenido ?? null : null;
        copia.source = retrato ? null : this._ventana?.get_compositor_private() ?? null;
        copia.content = retrato;
    }

    _mostrar(copia) {
        this._surtir(copia);
        this._encajar(copia);
        copia.ease({
            opacity: 255,
            duration: APARECER_MS,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            onStopped: () => {
                if (copia.opacity === 255 && this._asomado) {
                    this._soltarFotos();
                    this.tapar();
                }
            },
        });
    }

    _pensar() {
        // Al arrastrar llegan cientos de avisos: basta con mirar cada tanto.
        if (this._relojes.has('pensar'))
            return;
        this._luego('pensar', CALMA_MS, () => {
            const llenos = [...this._llenos()].sort().join();
            if (llenos !== this._antes) {
                this._antes = llenos;
                global.display.emit('in-fullscreen-changed');
            }
            if (!this._ventana)
                global.get_window_actors().some(a => this._adoptar(a.meta_window));
            if (!this._ventana)
                return;
            const visto = this._comoSeVe();
            if (visto === this._visto)
                return;
            // Congelado antes de su primer cuadro, se quedaría en negro.
            const falta = this._nacio + ESTRENO_MS - GLib.get_monotonic_time() / 1000;
            if (visto !== '1' && falta > 0) {
                this._luego('estreno', falta, () => this._pensar());
                return;
            }
            this._visto = visto;
            // Los videos son de Wayland y no miran el ratón.
            this._raton.seguir(visto === '1' &&
                this._ventana.get_client_type() === Meta.WindowClientType.X11);
            this._decir(`visto ${visto}`);
        });
    }

    // Las que tienes a la vista en este espacio. Las de escritorio no cuentan:
    // los íconos (DING) viven en una maximizada y transparente.
    _ventanas() {
        return global.workspace_manager.get_active_workspace().list_windows()
            .filter(v => v !== this._ventana && !v.minimized && v.showing_on_its_workspace() &&
                v.get_window_type() !== Meta.WindowType.DESKTOP);
    }

    _libre(x, y) {
        return !this._ventanas().some(v => {
            const r = v.get_frame_rect();
            return x >= r.x && y >= r.y && x < r.x + r.width && y < r.y + r.height;
        });
    }

    _llenos() {
        return new Set(this._ventanas().filter(v => v.is_fullscreen()).map(v => v.get_monitor()));
    }

    _comoSeVe() {
        if (!this._seVe())
            return this._llenos().size ? 'lleno' : '0';
        const calma = !this._interfaz.get_boolean('enable-animations') ||
            this._energia.power_saver_enabled;
        return calma ? 'quieto' : '1';
    }

    _seVe() {
        if (Main.sessionMode.isLocked || Main.screenShield?.active)
            return false;
        if (Main.overview.visible)
            return true;
        const ventanas = this._ventanas();
        const tapados = new Set(ventanas
            .filter(v => v.is_fullscreen() || maximizada(v))
            .map(v => v.get_monitor()));
        const marcos = ventanas.map(v => v.get_frame_rect());
        return Main.layoutManager.monitors.some(m => !tapados.has(m.index) &&
            destapado(Main.layoutManager.getWorkAreaForMonitor(m.index), marcos) > RENDIJA);
    }

    _ajuste(nombre) {
        try {
            const [, bytes] = this._estado.get_child(nombre).load_contents(null);
            return new TextDecoder().decode(bytes).trim();
        } catch {
            return '';
        }
    }

    get puesto() {
        return this._ajuste('fondo');
    }

    // Con un animado elegido, tu imagen de GNOME no debe verse nunca: ni al
    // iniciar sesión ni mientras el motor cambia de uno a otro.
    tapar(si = !!this._ajuste('fondo')) {
        if (this._tapado === si)
            return;
        // Si vienes de una imagen, se queda hasta que el animado la cubra.
        if (si && !(this._asomado && this._ventana))
            return;
        this._tapado = si;
        if (!si)
            this._soltarFotos();
        for (const telon of this._telones) {
            telon.ease({
                opacity: si ? 255 : 0,
                duration: TELON_MS,
                mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            });
        }
    }

    // Elegiste una imagen: el animado deja de verse ya, sin esperar a que su motor
    // cierre.
    despedir() {
        this._despedida = this._ventana;
        this._tapado = false;
        this._soltarFotos();
        for (const actor of [...this._copias, ...this._telones]) {
            actor.remove_all_transitions();
            actor.opacity = 0;
        }
    }

    recibir() {
        if (this._despedida && this._despedida === this._ventana) {
            this._despedida = null;
            for (const copia of this._copias)
                this._mostrar(copia);
        }
        this.tapar();
    }

    relevar(cambiar) {
        return new Promise(listo => {
            const faltan = new Set(Main.layoutManager._bgManagers);
            const fin = () => {
                this._alRelevar = null;
                listo();
            };
            this._luego('relevo', RELEVO_MS, fin);
            this._alRelevar = quien => {
                faltan.delete(quien);
                // Un respiro: el cuadro con la imagen nueva aún no se ha pintado.
                if (!faltan.size)
                    this._luego('relevo', 34, fin);
            };
            cambiar();
        });
    }

    _decir(texto) {
        pedir(texto).catch(e => {
            this._visto = null;
            console.debug(`skene: ${e.message}`);
        });
    }
}
