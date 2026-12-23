import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {Iris} from './iris.js';
import {Laboratorio} from './miniatura.js';
import {Opciones, boton} from './opciones.js';
import {pedir} from './servicio.js';
import {Taller} from './taller.js';
import {Recorte, negado, pintarBytes} from './versiones.js';

export const ATAJO = '<Super><Shift>w';

const [CHICA, GRANDE] = [{ancho: 110, alto: 340}, {ancho: 310, alto: 490}];
const SEPARA = 12;
const SESGO = 0.12;
const LARGO = Math.ceil(GRANDE.ancho + SESGO * GRANDE.alto);
const ALCANCE = 5;
const PRISA_MS = 55;
const PREVIA_MS = 180;
const VELO_MS = 90;

// Múltiplo de cuatro: así las filas no llevan relleno.
const cuatro = n => 4 * Math.ceil(n / 4);
const entre = (a, b, t) => a + (b - a) * t;

const Corte = GObject.registerClass({GTypeName: 'SkeneCorte'},
class Corte extends Recorte {
    receta() {
        return [
            'uniform vec2 tam; uniform float ancho; uniform float foco; uniform float grano;',
            `vec2 p = (cogl_tex_coord_in[0].xy - 0.5) * tam;
             float lado = ancho * 0.5 - abs(p.x - ${SESGO} * p.y);
             float borde = min(lado, tam.y * 0.5 - abs(p.y));
             float dentro = smoothstep(0.0, grano, lado);
             float linea = (1.0 - smoothstep(2.0, 2.0 + grano, borde)) * mix(0.25, 1.0, foco);
             vec3 luz = cogl_color_out.rgb * mix(0.55, 1.0, foco);
             cogl_color_out = vec4(mix(luz, vec3(1.0), linea), 1.0) * dentro
                 * cogl_color_in.a;`,
        ];
    }
});

export class Carrusel {
    constructor(skene) {
        this._skene = skene;
        this._interfaz = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
        this._oido = global.display.connect('accelerator-activated', (_d, accion) => {
            if (accion === this._accion)
                this.alternar();
        });
    }

    destroy() {
        this.cerrar();
        this.atajo(null);
        global.display.disconnect(this._oido);
    }

    atajo(teclas) {
        if (teclas === this._teclas && this._accion)
            return;
        if (this._accion)
            global.display.ungrab_accelerator(this._accion);
        this._teclas = teclas;
        this._accion = teclas
            ? global.display.grab_accelerator(teclas, Meta.KeyBindingFlags.NONE) : 0;
        if (this._accion) {
            Main.wm.allowKeybinding(Meta.external_binding_name_for_action(this._accion),
                Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW);
        } else if (teclas) {
            console.warn(`skene: el atajo ${teclas} no se puede usar o ya es de otra cosa`);
        }
    }

    alternar() {
        if (this._capa)
            this.cerrar();
        else
            this.abrir().catch(e => console.error('skene: carrusel', e));
    }

    async abrir() {
        const m = Main.layoutManager.currentMonitor ?? Main.layoutManager.primaryMonitor;
        this._k = Math.min(m.height / 1080, m.width / 1200);
        const capa = new St.Widget({
            style_class: 'skene-carrusel', reactive: true, can_focus: true,
            x: m.x, y: m.y, width: m.width, height: m.height,
            accessible_name: 'Elegir fondo',
        });
        this._capa = capa;
        this._laboratorio = new Laboratorio();
        this._items ??= [];
        this._tarjetas = new Map();
        this._indice = this._pos = 0;

        this._asomada = null;
        this._previa = new Clutter.Actor({
            opacity: 0, width: m.width, height: m.height});
        const velo = new St.Widget({style_class: 'skene-velo', width: m.width, height: m.height});
        this._fila = new Clutter.Actor({x: m.width / 2, y: m.height / 2});
        [this._previa, velo, this._fila].forEach(a => capa.add_child(a));
        capa.set_clip(0, 0, m.width, m.height);
        this._opciones = new Opciones({
            otro: () => {
                this._ordenar('otro');
                this.cerrar();
            },
            ajustes: () => {
                this.cerrar();
                this._skene.openPreferences();
            },
        });
        this._opciones.leer();
        this._iris = new Iris(capa, Math.round(Math.min(116, 96 * this._k)), this._opciones);
        this._letrero = new St.Label({
            style_class: 'skene-letrero',
            y: m.height / 2 + (GRANDE.alto / 2 + 44) * this._k,
        });
        this._letrero.add_constraint(new Clutter.AlignConstraint({
            source: capa, align_axis: Clutter.AlignAxis.X_AXIS, factor: 0.5}));
        capa.add_child(this._letrero);
        this._pildora = boton('Personalizar  ·  E', 'document-edit-symbolic', () => this._afinar(), 'skene-asa');
        this._pildora.y = this._letrero.y + 40;
        this._pildora.add_constraint(new Clutter.AlignConstraint({
            source: capa, align_axis: Clutter.AlignAxis.X_AXIS, factor: 0.5}));
        this._pildora.hide();
        capa.add_child(this._pildora);

        capa.connect('key-press-event', (_a, e) => this._tecla(e));
        capa.connect('button-press-event', (_a, e) => {
            if (this._taller || this._iris.toca(e) ||
                this._pildora.contains(global.stage.get_event_actor(e)))
                return Clutter.EVENT_PROPAGATE;
            this.cerrar();
            return Clutter.EVENT_STOP;
        });
        capa.connect('scroll-event', (_a, e) => this._rueda(e));
        Main.uiGroup.add_child(capa);
        this._permiso = Main.pushModal(capa, {actionMode: Shell.ActionMode.POPUP});
        if (negado(this._permiso)) {
            this.cerrar();
            return;
        }
        capa.grab_key_focus();
        this._quieta = !this._interfaz.get_boolean('enable-animations');
        if (!this._quieta) {
            velo.opacity = 0;
            velo.ease({opacity: 255, duration: VELO_MS, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
        }
        this._reloj = new Clutter.Timeline({actor: capa, duration: 1000, repeat_count: -1});
        this._reloj.connect('new-frame', () => this._andar(this._reloj.get_delta()));
        this._ubicar(this._skene.puesto);

        let texto = '';
        try {
            texto = await pedir('fondos');
        } catch (e) {
            console.warn(`skene: sin fondos: ${e.message}`);
            this._aviso = 'El servicio de Skene no responde: systemctl --user restart skene';
        }
        if (this._capa !== capa || (texto && texto === this._lista && this._puesto === texto.split('\n')[0]))
            return;
        this._lista = texto;
        const [puesto, ...filas] = texto.split('\n');
        this._tarjetas.forEach(t => t.destroy());
        this._tarjetas.clear();
        this._items = filas.filter(f => f).map(f => {
            const [id, ruta, titulo, ajustes] = f.split('\t');
            return {id, ruta, titulo, ajustes: Number(ajustes)};
        });
        this._ubicar(puesto);
        this._laboratorio.adelantar(this._items.map(t => t.ruta), ...this._medida());
    }

    _ubicar(puesto) {
        this._puesto = puesto;
        const imagen = puesto ? null : this._imagenPuesta();
        const actual = this._items.findIndex(t => puesto ? t.id === puesto : t.ruta === imagen);
        this._indice = this._pos = Math.max(0, actual);
        this._enfocar(this._indice);
        this._colocar();
    }

    _medida() {
        return [cuatro(LARGO * this._k), Math.round(GRANDE.alto * this._k)];
    }

    cerrar() {
        const capa = this._capa;
        if (!capa)
            return;
        this._volver();
        this._iris.destroy();
        this._iris = null;
        this._opciones.destroy();
        this._capa = null;
        this._laboratorio.cerrar();
        this._aviso = null;
        this._reloj?.stop();
        this._reloj = null;
        if (this._espera)
            GLib.source_remove(this._espera);
        this._espera = 0;
        if (this._permiso)
            Main.popModal(this._permiso);
        this._permiso = null;
        this._tarjetas.clear();
        capa.reactive = false;
        capa.ease({
            opacity: 0, duration: this._quieta ? 0 : VELO_MS, mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            onStopped: () => capa.destroy(),
        });
    }

    _clave() {
        return this._interfaz.get_string('color-scheme') === 'prefer-dark'
            ? 'picture-uri-dark' : 'picture-uri';
    }

    _imagenPuesta() {
        const uri = new Gio.Settings({schema_id: 'org.gnome.desktop.background'})
            .get_string(this._clave());
        return uri ? Gio.File.new_for_uri(uri).get_path() : null;
    }

    _enfocar(i) {
        if (this._items.length)
            this._indice = Math.min(this._items.length - 1, Math.max(0, i));
        const falta = this._indice - this._pos;
        this._pos += Math.sign(falta) * Math.max(0, Math.abs(falta) - ALCANCE);
        for (const [j, t] of this._tarjetas) {
            if (Math.abs(j - this._indice) > ALCANCE + 1 && Math.abs(j - this._pos) > ALCANCE + 1) {
                t.destroy();
                this._tarjetas.delete(j);
            }
        }
        for (let d = 0; d <= ALCANCE; d++) {
            this._tarjeta(this._indice + d);
            this._tarjeta(this._indice - d);
        }
        this._titular();
        this._asomar();
        this._tarjetas.get(this._indice)?.grab_key_focus();
        if (this._quieta) {
            this._pos = this._indice;
            this._colocar();
        } else {
            this._reloj.start();
        }
    }

    _andar(ms) {
        const falta = this._indice - this._pos;
        this._pos = Math.abs(falta) < 0.002
            ? this._indice : this._pos + falta * (1 - Math.exp(-ms / PRISA_MS));
        this._colocar();
        if (this._pos === this._indice)
            this._reloj.stop();
    }

    _colocar() {
        const lejos = (GRANDE.ancho + CHICA.ancho) / 2 + SEPARA;
        for (const [i, t] of this._tarjetas) {
            const d = i - this._pos;
            const a = Math.abs(d);
            const foco = Math.max(0, 1 - a);
            const escala = entre(CHICA.alto, GRANDE.alto, foco) / GRANDE.alto;
            const x = Math.sign(d) *
                (Math.min(a, 1) * lejos + Math.max(0, a - 1) * (CHICA.ancho + SEPARA));
            t.visible = a < ALCANCE;
            t.set_position((x - LARGO / 2) * this._k, -GRANDE.alto / 2 * this._k);
            t.set_scale(escala, escala);
            t.opacity = 255 * Math.min(1, Math.max(0, ALCANCE - a));
            t._anchoVisible = entre(CHICA.ancho, GRANDE.ancho, foco) * this._k / escala;
            t._corte.medir({
                tam: [LARGO * this._k, GRANDE.alto * this._k],
                ancho: t._anchoVisible,
                grano: 1.3 / escala,
                foco,
            });
        }
    }

    _pulsar(evento) {
        const [x, y] = evento.get_coords();
        for (const [i, t] of this._tarjetas) {
            if (!t.visible)
                continue;
            const [ok, u, v] = t.transform_stage_point(x, y);
            if (!ok || v < 0 || v > t.height)
                continue;
            const centro = t.width / 2 + SESGO * (v - t.height / 2);
            if (Math.abs(u - centro) > t._anchoVisible / 2)
                continue;
            if (i === this._indice)
                this._elegir();
            else
                this._enfocar(i);
            break;
        }
        return Clutter.EVENT_STOP;
    }

    _tarjeta(i) {
        const item = this._items[i];
        if (!item || this._tarjetas.has(i))
            return;
        const [ancho, alto] = [LARGO * this._k, GRANDE.alto * this._k];
        const t = new St.Widget({
            style_class: 'skene-tarjeta', reactive: true, can_focus: true, width: ancho, height: alto,
            accessible_name: item.id ? `${item.titulo}, animado` : item.titulo,
            clip_to_allocation: true,
        });
        t.set_pivot_point(0.5, 0.5);
        t._corte = new Corte();
        t.add_effect(t._corte);
        t.connect('button-press-event', (_t, evento) => this._pulsar(evento));
        if (item.id) {
            const marca = new St.Icon({
                icon_name: 'media-playback-start-symbolic', style_class: 'skene-marca'});
            marca.add_constraint(new Clutter.AlignConstraint({
                source: t, align_axis: Clutter.AlignAxis.X_AXIS, factor: 0.42}));
            marca.add_constraint(new Clutter.AlignConstraint({
                source: t, align_axis: Clutter.AlignAxis.Y_AXIS, factor: 0.95}));
            t.add_child(marca);
        }
        this._tarjetas.set(i, t);
        this._fila.add_child(t);
        let viva = true;
        t.connect('destroy', () => (viva = false));
        this._laboratorio.chica(item.ruta, ...this._medida()).then(imagen => {
            if (viva)
                t.insert_child_at_index(this._cuadro(imagen, ancho, alto), 0);
        }).catch(e => console.debug(`skene: sin miniatura de ${item.ruta}: ${e.message}`));
    }

    _cuadro(imagen, width, height) {
        const content = St.ImageContent.new_with_preferred_size(imagen.ancho, imagen.alto);
        pintarBytes(content, imagen);
        return new Clutter.Actor({content, width, height});
    }

    _asomar() {
        if (this._espera)
            GLib.source_remove(this._espera);
        this._espera = 0;
        const item = this._items[this._indice];
        const irse = () => this._previa.ease({
            opacity: 0, duration: this._quieta ? 0 : 200, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
        if (!item || item.id) {
            irse();
            return;
        }
        this._espera = GLib.timeout_add(GLib.PRIORITY_DEFAULT, PREVIA_MS, () => {
            this._espera = 0;
            const {width, height} = this._capa;
            const capa = this._capa;
            this._laboratorio.grande(item.ruta, cuatro(width), Math.round(height)).then(imagen => {
                if (this._capa !== capa || this._items[this._indice] !== item)
                    return;
                this._previa.destroy_all_children();
                this._previa.add_child(this._cuadro(imagen, width, height));
                this._asomada = item;
                this._previa.ease({opacity: 255, duration: this._quieta ? 0 : 200,
                    mode: Clutter.AnimationMode.EASE_OUT_QUAD});
            }).catch(e => console.debug(`skene: sin vista de ${item.ruta}: ${e.message}`));
            return GLib.SOURCE_REMOVE;
        });
    }

    _titular() {
        const n = this._items.length;
        this._letrero.text = n ? this._items[this._indice].titulo : this._aviso ?? '';
        this._pildora.visible = !!this._items[this._indice]?.ajustes;
        this._iris.mostrar(this._indice, n, !!this._items[this._indice]?.id, this._letrero.text);
    }

    _rueda(evento) {
        if (this._taller || this._iris.ampliado)
            return Clutter.EVENT_STOP;
        const D = Clutter.ScrollDirection;
        const paso = {[D.UP]: -1, [D.LEFT]: -1, [D.DOWN]: 1, [D.RIGHT]: 1}[evento.get_scroll_direction()];
        if (paso)
            this._enfocar(this._indice + paso);
        return Clutter.EVENT_STOP;
    }

    _tecla(evento) {
        if (this._taller) {
            this._taller.tecla(evento);
            return Clutter.EVENT_STOP;
        }
        const tecla = evento.get_key_symbol();
        const saltos = {
            [Clutter.KEY_Left]: -1, [Clutter.KEY_Right]: 1,
            [Clutter.KEY_Up]: -1, [Clutter.KEY_Down]: 1,
            [Clutter.KEY_Page_Up]: -ALCANCE, [Clutter.KEY_Page_Down]: ALCANCE,
            [Clutter.KEY_Home]: -Infinity, [Clutter.KEY_End]: Infinity,
        };
        if (tecla === Clutter.KEY_F2 || (this._iris.ampliado && tecla === Clutter.KEY_Escape)) {
            this._iris.alternar();
            this._capa.grab_key_focus();
        } else if (tecla === Clutter.KEY_m || tecla === Clutter.KEY_M) {
            this._opciones.silenciar();
        } else if (this._iris.ampliado) {
            const D = St.DirectionType;
            const rumbo = {
                [Clutter.KEY_Left]: D.LEFT, [Clutter.KEY_Right]: D.RIGHT,
                [Clutter.KEY_Up]: D.UP, [Clutter.KEY_Down]: D.DOWN,
                [Clutter.KEY_Tab]: D.TAB_FORWARD, [Clutter.KEY_ISO_Left_Tab]: D.TAB_BACKWARD,
            }[tecla];
            if (rumbo !== undefined)
                this._iris.mover(rumbo);
        } else if (tecla === Clutter.KEY_e || tecla === Clutter.KEY_E) {
            this._afinar();
        } else if (tecla in saltos) {
            this._enfocar(this._indice + saltos[tecla]);
        } else if (tecla === Clutter.KEY_Return || tecla === Clutter.KEY_KP_Enter) {
            this._elegir();
        } else if (tecla === Clutter.KEY_Escape) {
            this.cerrar();
        }
        return Clutter.EVENT_STOP;
    }

    get afinando() {
        return !!this._taller;
    }

    _afinar() {
        const item = this._items[this._indice];
        if (!item?.ajustes || this._taller || this._eligiendo)
            return;
        this._taller = new Taller(this._capa, item, {
            colgar: capa => this._skene.colgar(capa),
            volver: () => {
                this._volver();
                this._tarjetas.get(this._indice)?.grab_key_focus();
            },
        }, this._opciones.enPausa && item.id === this._puesto);
        // Después de pedir sus ajustes: el servicio atiende en orden y abrir tarda.
        if (item.id !== this._puesto) {
            this._puesto = item.id;
            this._ordenar(`pon ${item.id}`);
        }
        this._skene.pensar();
    }

    _volver() {
        if (!this._taller)
            return;
        this._taller.destroy();
        this._taller = null;
        this._skene.pensar();
    }

    async _elegir() {
        const item = this._items[this._indice];
        if (!item || this._eligiendo)
            return;
        const [capa, puesto] = [this._capa, this._puesto];
        if (this._asomada !== item) {
            this._previa.remove_all_transitions();
            this._previa.opacity = 0;
        }
        if (item.id) {
            if (item.id !== puesto)
                this._ordenar(`pon ${item.id}`);
            this.cerrar();
            return;
        }
        const fondo = new Gio.Settings({schema_id: 'org.gnome.desktop.background'});
        const uri = Gio.File.new_for_path(item.ruta).get_uri();
        const sinImagen = fondo.get_string('picture-options') === 'none';
        if (sinImagen || fondo.get_string(this._clave()) !== uri) {
            this._eligiendo = true;
            await this._skene.relevar(() => {
                fondo.set_string(this._clave(), uri);
                if (sinImagen)
                    fondo.set_string('picture-options', 'zoom');
            });
            this._eligiendo = false;
        }
        if (puesto) {
            this._skene.despedir();
            this._ordenar('quita');
        }
        if (this._capa === capa)
            this.cerrar();
    }

    async _ordenar(orden) {
        try {
            await pedir(orden);
        } catch (e) {
            Main.notifyError('Skene', e.message);
            this._skene.recibir();
            return;
        }
        this._skene.tapar();
    }
}
