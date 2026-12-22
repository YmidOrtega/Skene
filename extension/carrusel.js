// No toca los archivos de Wallpapi: cambia métodos en su objeto vivo y los devuelve al
// apagarse. Si una versión nueva ya no los tiene, no se engancha y Wallpapi
// sigue como siempre.

import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {miniatura} from './miniatura.js';

const UUID = 'wallpapi@shalnark';
const METODOS = ['_openOverlay', '_closeOverlay', '_rescan', '_buildSlice', '_setFocus',
    '_schedulePreview', '_cancelPreview', '_stopLoading', '_loadThumbnail', '_activate',
    '_onKeyPress', '_showMessage', '_applyCarouselVisual', '_resliceVisual', '_cropTo',
    '_borderFor'];
// Las medidas de Wallpapi: así comparten miniaturas guardadas y forma.
const [ANCHO, ALTO, MARGEN, SESGO] = [1240, 980, 6, 0.12];
const ALTO_TARJETA = 560;
const [CHICA, GRANDE] = [[110, 340], [310, 490]];
const MAPAS = ['_sliceImgs', '_sliceLabels', '_sliceDims', '_pixbufs'];

const llano = t => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const nombre = ruta => ruta.split('/').pop();

export class Carrusel {
    constructor(skene) {
        this._skene = skene;
        this._w = null;
        this._actual = '';
        this._escenas = new Map(); // miniatura → {id, titulo}
        this._limpiar();
        this._senal = Main.extensionManager.connect('extension-state-changed',
            (_m, e) => e.uuid === UUID && this._enganchar());
        this._enganchar();
    }

    destroy() {
        this._fin = true;
        this._limpiar();
        Main.extensionManager.disconnect(this._senal);
        this._soltar();
    }

    _limpiar() {
        if (this._ocio)
            GLib.source_remove(this._ocio);
        this._ocio = 0;
        this._consulta = '';
        this._imagenes = [];
        this._vistas = new Map();
        this._laminas = new Map();
        this._puestas = new WeakMap();
        this._pedidas = new Set();
        this._letrero = null;
        this._buscador = null;
    }

    async _enganchar() {
        const w = Main.extensionManager.lookup(UUID)?.stateObj;
        if (!w || w === this._w)
            return;
        this._soltar();
        const lib = await import(w.dir.get_child('lib.js').get_uri()).catch(() => ({}));
        if (this._fin || this._w || w !== Main.extensionManager.lookup(UUID)?.stateObj)
            return;
        this._lib = lib;
        const falta = [...METODOS.filter(m => typeof w[m] !== 'function'),
            ...['thumbnailCachePath', 'shearPixbuf'].filter(f => typeof lib[f] !== 'function')];
        if (falta.length) {
            console.warn(`skene: Wallpapi cambió (falta ${falta}); sigue sin los animados`);
            return;
        }
        this._w = w;
        const cambiar = (metodo, f) => {
            const original = w[metodo];
            w[metodo] = (...args) => f(original.bind(w), ...args);
        };
        cambiar('_openOverlay', original => {
            if (w._overlay)
                return;
            this._limpiar();
            original();
            this._pedirCatalogo();
        });
        cambiar('_closeOverlay', original => {
            original();
            this._limpiar();
            this._skene.asomar(false);
        });
        cambiar('_rescan', original => {
            original();
            this._imagenes = [...w._items];
            this._pintar(this._rutaActual());
        });
        cambiar('_buildSlice', (original, ruta, i) => this._tarjeta(original(ruta, i), ruta, i));
        cambiar('_loadThumbnail', (original, ruta, i) => {
            if (w._theme?.kind === 'comic') {
                original(ruta, i);
                if (w._pixbufs.has(i))
                    this._vistas.set(ruta, w._pixbufs.get(i));
                this._rotular(ruta, i);
            } else {
                this._traer(ruta);
            }
        });
        cambiar('_applyCarouselVisual', (_original, i, ancho, alto) => this._dibujar(i, ancho, alto));
        cambiar('_setFocus', (original, i) => {
            original(i);
            this._titular();
        });
        // Un animado tarda en abrir: al pasar por él vuelve lo que tenías.
        cambiar('_schedulePreview', (original, ruta) => {
            const imagen = !this._escenas.has(ruta) && ruta !== this._fija();
            this._skene.asomar(imagen);
            original(imagen ? ruta : this._fija() ?? ruta);
        });
        cambiar('_activate', (original, i) => this._elegir(original, i));
        cambiar('_onKeyPress', (original, e) => this._tecla(e) ?? original(e));
        this._pedirCatalogo();
    }

    _soltar() {
        const w = this._w;
        if (!w)
            return;
        if (w._overlay)
            w._closeOverlay();
        for (const m of METODOS)
            delete w[m];
        this._w = null;
    }

    async _pedirCatalogo() {
        let texto = '';
        try {
            texto = await this._skene.pedir('catalogo');
        } catch (e) {
            console.debug(`skene: sin catálogo: ${e.message}`);
        }
        const w = this._w;
        if (!w)
            return;
        const [actual, ...filas] = texto.split('\n');
        const igual = texto === this._texto;
        this._texto = texto;
        this._actual = actual;
        this._escenas = new Map(filas.filter(f => f).map(f => {
            const [id, ruta, titulo] = f.split('\t');
            return [ruta, {id, titulo}];
        }));
        // Si llegó distinto con el carrusel abierto, entra sin moverte de sitio,
        // salvo que lo puesto sea un animado que aún no se veía.
        if (w._overlay && !igual)
            this._pintar(this._rutaActual() ?? w._items[w._focusIndex]);
    }

    _rutaActual() {
        for (const [ruta, {id}] of this._escenas) {
            if (id === this._actual)
                return ruta;
        }
        return this._w?._items[this._w._focusIndex];
    }

    _fija() {
        const o = this._w._originalWallpaper;
        const oscuro = St.Settings.get().color_scheme === St.SystemColorScheme.PREFER_DARK;
        const uri = o && (oscuro ? o.dark : o.light);
        return uri?.startsWith('file://') ? decodeURIComponent(uri.slice(7)) : null;
    }

    _titulo(ruta) {
        return this._escenas.get(ruta)?.titulo || nombre(ruta);
    }

    _pintar(foco) {
        const w = this._w;
        if (!w._overlay)
            return;
        w._stopLoading();
        w._carouselArea.destroy_all_children();
        MAPAS.forEach(m => w[m].clear());
        w._sliceActors = [];
        w._comicPanels = [];
        w._polStart = 0;

        const palabras = llano(this._consulta).split(/\s+/).filter(p => p);
        w._items = [...this._imagenes, ...this._escenas.keys()].filter(ruta => {
            const t = llano(this._titulo(ruta));
            return palabras.every(p => t.includes(p));
        });
        w._items.forEach((ruta, i) => {
            const tarjeta = w._buildSlice(ruta, i);
            w._carouselArea.add_child(tarjeta);
            w._sliceActors.push(tarjeta);
            const vista = this._vistas.get(ruta);
            if (vista) {
                w._pixbufs.set(i, vista);
                w._sliceDims.set(i, [vista.get_width(), vista.get_height()]);
            }
        });
        if (w._items.length) {
            w._setFocus(Math.max(0, w._items.indexOf(foco)));
        } else {
            w._cancelPreview();
            this._titular();
        }
    }

    _tarjeta(tarjeta, ruta, i) {
        this._rotular(ruta, i);
        if (this._escenas.has(ruta)) {
            const marca = new St.Icon({
                icon_name: 'media-playback-start-symbolic',
                style_class: 'skene-marca',
            });
            marca.add_constraint(new Clutter.AlignConstraint({
                source: tarjeta, align_axis: Clutter.AlignAxis.X_AXIS, factor: 0.5}));
            marca.add_constraint(new Clutter.AlignConstraint({
                source: tarjeta, align_axis: Clutter.AlignAxis.Y_AXIS, factor: 0.95}));
            tarjeta.add_child(marca);
        }
        return tarjeta;
    }

    async _traer(ruta) {
        const pedidas = this._pedidas;
        if (pedidas.has(ruta))
            return;
        pedidas.add(ruta);
        let vista;
        try {
            const copia = Gio.File.new_for_path(this._lib.thumbnailCachePath(ruta, ANCHO, ALTO));
            GLib.mkdir_with_parents(copia.get_parent().get_path(), 0o755);
            vista = await miniatura(Gio.File.new_for_path(ruta), copia, ANCHO, ALTO, ALTO_TARJETA);
        } catch (e) {
            console.debug(`skene: sin miniatura de ${ruta}: ${e.message}`);
            return;
        }
        // El carrusel pudo cerrarse o filtrarse mientras tanto.
        const w = this._w;
        if (pedidas !== this._pedidas || !w?._overlay)
            return;
        this._vistas.set(ruta, vista);
        const i = w._items.indexOf(ruta);
        const tarjeta = w._sliceActors[i];
        if (!tarjeta)
            return;
        w._pixbufs.set(i, vista);
        w._sliceDims.set(i, [vista.get_width(), vista.get_height()]);
        if (tarjeta.visible)
            w._resliceVisual(i, tarjeta.width, tarjeta.height);
    }

    _dibujar(i, ancho, alto) {
        const w = this._w;
        const [tarjeta, actor, vista] = [w._sliceActors[i], w._sliceImgs.get(i), w._pixbufs.get(i)];
        if (!tarjeta || !actor)
            return;
        const elegida = i === w._focusIndex;
        tarjeta.style_class = elegida ? 'wallpapi-slice wallpapi-slice-selected' : 'wallpapi-slice';
        const clave = this._clave(i, ancho, alto, elegida);
        if (!vista || !w._coglContext || this._puestas.get(actor) === clave)
            return;
        const lamina = this._lamina(i, ancho, alto, elegida);
        if (!lamina)
            return;
        actor.content.set_bytes(w._coglContext, lamina.bytes, Cogl.PixelFormat.RGBA_8888,
            lamina.ancho, lamina.alto, lamina.fila);
        actor.set_size(lamina.ancho, lamina.alto);
        actor.set_position(Math.round((ancho - lamina.ancho) / 2), MARGEN);
        actor.opacity = elegida ? 255 : 170;
        this._puestas.set(actor, clave);
        this._adelantar();
    }

    _clave(i, ancho, alto, elegida) {
        return `${this._w._items[i]}|${ancho}|${alto}|${elegida}`;
    }

    _lamina(i, ancho, alto, elegida) {
        const w = this._w;
        const clave = this._clave(i, ancho, alto, elegida);
        let lamina = this._laminas.get(clave);
        if (!lamina) {
            const corte = w._cropTo(w._pixbufs.get(i), Math.max(1, ancho), Math.max(1, alto - 2 * MARGEN));
            if (!corte)
                return null;
            const p = this._lib.shearPixbuf(corte, SESGO, w._borderFor(elegida));
            lamina = {bytes: new GLib.Bytes(p.get_pixels()), ancho: p.get_width(),
                alto: p.get_height(), fila: p.get_rowstride()};
            this._laminas.set(clave, lamina);
        }
        return lamina;
    }

    // En los ratos libres deja listas las tarjetas de la próxima flecha, de a una.
    _adelantar() {
        this._ocio ||= GLib.idle_add(GLib.PRIORITY_LOW, () => {
            const w = this._w;
            const foco = w?._focusIndex;
            const falta = !w?._overlay ? null : [
                [foco, ...CHICA, false], [foco + 1, ...GRANDE, true], [foco - 1, ...GRANDE, true],
                [foco + 5, ...CHICA, false], [foco - 5, ...CHICA, false],
                [foco + 2, ...GRANDE, true], [foco - 2, ...GRANDE, true],
            ].find(t => w._pixbufs.has(t[0]) && !this._laminas.has(this._clave(...t)));
            if (falta && this._lamina(...falta))
                return GLib.SOURCE_CONTINUE;
            this._ocio = 0;
            return GLib.SOURCE_REMOVE;
        });
    }

    _rotular(ruta, i) {
        const rotulo = this._w._sliceLabels.get(i);
        if (rotulo && this._escenas.has(ruta))
            rotulo.text = this._titulo(ruta);
    }

    _titular() {
        const w = this._w;
        if (!w._overlay)
            return;
        if (!this._letrero) {
            const nuevo = (clase, y) => {
                const l = new St.Label({style_class: clase, y});
                l.add_constraint(new Clutter.AlignConstraint({
                    source: w._overlay, align_axis: Clutter.AlignAxis.X_AXIS, factor: 0.5}));
                w._overlay.add_child(l);
                return l;
            };
            this._buscador = nuevo('skene-buscador', 64);
            const alto = w._overlay.height;
            this._letrero = nuevo('skene-letrero',
                w._theme?.kind === 'carousel' ? Math.min(alto / 2 + 290, alto - 76) : alto - 76);
        }
        const n = w._items.length;
        const ruta = w._items[w._focusIndex];
        this._letrero.text = n ? this._titulo(ruta) : `Nada tuyo se llama «${this._consulta.trim()}»`;
        this._buscador.text = this._consulta
            ? `${this._consulta}  ·  ${n}`
            : `${n} fondos  ·  escribe para buscar`;
    }

    _tecla(evento) {
        const w = this._w;
        const tecla = evento.get_key_symbol();
        const antes = this._consulta;
        const M = Clutter.ModifierType;
        if (evento.get_state() & (M.CONTROL_MASK | M.MOD1_MASK | M.SUPER_MASK | M.MOD4_MASK))
            return undefined;
        if (tecla === Clutter.KEY_Escape && antes) {
            this._consulta = '';
        } else if (tecla === Clutter.KEY_BackSpace) {
            this._consulta = [...antes].slice(0, -1).join('');
        } else {
            const letra = Clutter.keysym_to_unicode(tecla);
            const c = letra ? String.fromCodePoint(letra) : '';
            if (!/^[\p{L}\p{N}\p{P}\p{S} ]$/u.test(c) || (c === ' ' && !antes))
                return undefined;
            this._consulta += c;
        }
        if (this._consulta !== antes)
            this._pintar(w._items[w._focusIndex] ?? this._rutaActual());
        return Clutter.EVENT_STOP;
    }

    _elegir(original, i) {
        const w = this._w;
        const ruta = w._items[i];
        const escena = this._escenas.get(ruta);
        if (!ruta)
            return;
        if (escena) {
            // Al cerrar sin confirmar, Wallpapi devuelve tu imagen: queda debajo.
            this._skene.tapar(true);
            w._closeOverlay();
            if (escena.id !== this._actual)
                this._ordenar(`pon ${escena.id}`);
            this._actual = escena.id;
        } else {
            original(i);
            if (this._actual) {
                this._skene.asomar(true);
                this._ordenar('quita');
            }
            this._actual = '';
        }
    }

    async _ordenar(orden) {
        try {
            await this._skene.pedir(orden);
        } catch (e) {
            this._actual = '';
            Main.notifyError('Skene', e.message);
        }
        this._skene.tapar();
        this._skene.asomar(false);
    }
}
