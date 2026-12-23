import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import St from 'gi://St';

import {Slider} from 'resource:///org/gnome/shell/ui/slider.js';

import {cumple} from './condicion.js';
import {boton, caja} from './opciones.js';
import {pedir} from './servicio.js';

const {HORIZONTAL, VERTICAL} = Clutter.Orientation;
const ANCHO = 420;
const MARGEN = 32;

const Riel = GObject.registerClass({GTypeName: 'SkeneRiel'}, class Riel extends Slider {
    vfunc_scroll_event() {
        return Clutter.EVENT_PROPAGATE;
    }
});

const entre01 = n => Math.min(1, Math.max(0, n));
const corto = n => Number(n.toFixed(4));

function aHsv(texto) {
    const [r, g, b] = texto.split(' ').map(Number);
    const max = Math.max(r, g, b);
    const d = max - Math.min(r, g, b);
    let h = 0;
    if (d)
        h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [h / 6, max ? d / max : 0, max];
}

function deHsv([h, s, v]) {
    const canal = n => {
        const k = (n + h * 6) % 6;
        return corto(entre01(v - v * s * Math.max(0, Math.min(k, 4 - k, 1))));
    };
    return [5, 3, 1].map(canal).join(' ');
}

const entero = ({clutter_text: t}) => {
    t.ellipsize = Pango.EllipsizeMode.NONE;
    t.line_wrap = true;
    t.line_wrap_mode = Pango.WrapMode.WORD_CHAR;
};

const css = texto => `rgb(${texto.split(' ').map(n => Math.round(entre01(Number(n)) * 255)).join(',')})`;

export class Taller {
    constructor(capa, item, hacer, pausado) {
        this._id = item.id;
        this._hacer = hacer;
        this._pausado = pausado;
        this._filas = [];
        this._valores = new Map();
        this._porMandar = new Map();

        this.actor = new St.Widget({style_class: 'skene-universo', reactive: true,
            width: capa.width, height: capa.height});
        capa.add_child(this.actor);
        hacer.colgar(this.actor);
        const copia = this.actor.get_last_child();
        copia.connect('notify::opacity', () => this._avisar());
        this._abierto = () => copia.opacity > 1;

        const ancho = Math.min(ANCHO, capa.width - 2 * MARGEN);
        const p = caja(VERTICAL, 10, {style_class: 'skene-taller', reactive: true,
            x: capa.width - ancho - MARGEN, y: MARGEN + 16, width: ancho});
        this._panel = p;
        this.actor.add_child(p);
        const titulo = new St.Label({text: item.titulo, style_class: 'skene-titulo'});
        titulo.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        p.add_child(titulo);
        this._aviso = new St.Label({style_class: 'skene-aviso'});
        entero(this._aviso);
        p.add_child(this._aviso);

        this._lista = new St.Viewport({x_expand: true,
            layout_manager: new Clutter.BoxLayout({orientation: VERTICAL, spacing: 4})});
        this._rollo = new St.ScrollView({y_expand: true, x_expand: true,
            hscrollbar_policy: St.PolicyType.NEVER, vscrollbar_policy: St.PolicyType.AUTOMATIC});
        this._rollo.add_actor ? this._rollo.add_actor(this._lista) : this._rollo.set_child(this._lista);
        this._rollo.height = capa.height - 2 * MARGEN - 210;
        p.add_child(this._rollo);

        const pie = caja(HORIZONTAL, 8);
        pie.add_child(boton('Listo', null, () => hacer.volver()));
        this._deAutor = boton('Como lo dejó el autor', null, () => this._restaurar());
        pie.add_child(this._deAutor);
        p.add_child(pie);
        p.add_child(new St.Label({style_class: 'skene-indice',
            text: '↑ ↓  Moverte     ← →  Cambiar     Supr  Original'}));
        this._avisar();
        this._leer();
    }

    destroy() {
        this._muerto = true;
        this.actor.destroy();
    }

    async _leer() {
        let filas;
        try {
            filas = JSON.parse(await pedir(`propiedades ${this._id}`));
        } catch (e) {
            this._error = e.message;
            if (!this._muerto)
                this._avisar();
            return;
        }
        if (this._muerto)
            return;
        this._lista.destroy_all_children();
        this._filas = filas.map(f => this._fila(f));
        this._repasar();
        this._panel.navigate_focus(null, St.DirectionType.TAB_FORWARD, false);
    }

    _avisar() {
        this._aviso.text = this._error ||
            (this._pausado ? 'El fondo está en pausa: verás los cambios cuando siga.'
                : this._abierto() ? '' : 'Abriendo el fondo…');
        this._aviso.visible = !!this._aviso.text;
    }

    _fila(dato) {
        const fila = {dato, valor: dato.valor};
        const hacer = {bool: '_bool', slider: '_slider', combo: '_combo', color: '_color',
            textinput: '_texto'}[dato.tipo];
        if (hacer) {
            this[hacer](fila);
            fila.actor.accessible_name = dato.texto;
            fila.actor.connect('key-focus-in', () => this._mostrar(fila.actor));
            this._valores.set(dato.clave, dato.valor);
        } else {
            fila.actor = new St.Label({text: dato.texto,
                style_class: dato.tipo === 'group' ? 'skene-grupo' : 'skene-indice'});
            entero(fila.actor);
        }
        this._lista.add_child(fila.actor);
        return fila;
    }

    _renglon(fila, clase = St.Button) {
        const actor = new clase({style_class: 'skene-renglon', can_focus: true, reactive: true,
            track_hover: true, x_expand: true});
        const dentro = caja(HORIZONTAL, 12, {x_expand: true});
        fila.rotulo = new St.Label({text: fila.dato.texto, x_expand: true,
            y_align: Clutter.ActorAlign.CENTER});
        entero(fila.rotulo);
        dentro.add_child(fila.rotulo);
        fila.actor = actor;
        return dentro;
    }

    _pasos(actor, mover) {
        actor.connect('key-press-event', (_a, e) => {
            const paso = {[Clutter.KEY_Left]: -1, [Clutter.KEY_Right]: 1}[e.get_key_symbol()];
            if (!paso)
                return Clutter.EVENT_PROPAGATE;
            mover(paso);
            return Clutter.EVENT_STOP;
        });
    }

    _bool(fila) {
        const dentro = this._renglon(fila);
        const llave = new St.Widget({style_class: 'skene-llave', y_align: Clutter.ActorAlign.CENTER});
        const bola = new St.Widget({style_class: 'skene-bola'});
        llave.add_child(bola);
        dentro.add_child(llave);
        fila.actor.set_child(dentro);
        fila.actor.connect('clicked', () => this._poner(fila, !fila.valor));
        this._pasos(fila.actor, paso => this._poner(fila, paso > 0));
        fila.pintar = () => {
            llave[fila.valor ? 'add_style_pseudo_class' : 'remove_style_pseudo_class']('checked');
            bola.x = fila.valor ? 20 : 3;
            bola.y = 3;
        };
    }

    _combo(fila) {
        const {opciones} = fila.dato;
        const dentro = this._renglon(fila);
        const dicho = new St.Label({style_class: 'skene-valor', y_align: Clutter.ActorAlign.CENTER});
        dentro.add_child(dicho);
        fila.actor.set_child(dentro);
        const mover = paso => {
            const i = opciones.findIndex(([v]) => v === fila.valor);
            if (opciones.length)
                this._poner(fila, opciones[(i + paso + opciones.length) % opciones.length][0]);
        };
        fila.actor.connect('clicked', () => mover(1));
        this._pasos(fila.actor, mover);
        fila.pintar = () => {
            const nombre = opciones.find(([v]) => v === fila.valor)?.[1] ?? '';
            dicho.text = `‹  ${nombre}  ›`;
        };
    }

    _riel(donde, nombre, alMover, paso) {
        const riel = new Riel(0);
        riel.accessible_name = nombre;
        riel.x_expand = true;
        riel.can_focus = false;
        riel.add_style_class_name('skene-riel');
        let callado = false;
        riel.connect('notify::value', () => callado || alMover(riel.value));
        donde.add_child(riel);
        return {
            poner: v => {
                callado = true;
                riel.value = entre01(v);
                callado = false;
            },
            mover: s => alMover(entre01(riel.value + s * paso)),
        };
    }

    _slider(fila) {
        const {min, max, paso, texto} = fila.dato;
        const cabeza = this._renglon(fila, St.Bin);
        const dicho = new St.Label({style_class: 'skene-valor'});
        cabeza.add_child(dicho);
        const todo = caja(VERTICAL, 4, {x_expand: true});
        todo.add_child(cabeza);
        const largo = max - min || 1;
        const riel = this._riel(todo, texto, v => {
            const n = min + Math.round(v * largo / paso) * paso;
            this._poner(fila, corto(Math.min(max, Math.max(min, n))));
        }, Math.max(paso / largo, 0.01));
        fila.actor.set_child(todo);
        this._pasos(fila.actor, riel.mover);
        fila.pintar = () => {
            dicho.text = `${corto(Number(fila.valor))}`;
            riel.poner((fila.valor - min) / largo);
        };
    }

    _color(fila) {
        const cabeza = this._renglon(fila);
        const muestra = new St.Widget({style_class: 'skene-muestra',
            y_align: Clutter.ActorAlign.CENTER});
        cabeza.add_child(muestra);
        fila.actor.set_child(cabeza);
        const boton_ = fila.actor;
        const mezcla = caja(VERTICAL, 2, {visible: false, x_expand: true,
            style_class: 'skene-mezcla'});
        fila.actor = caja(VERTICAL, 0, {x_expand: true});
        fila.actor.add_child(boton_);
        fila.actor.add_child(mezcla);
        boton_.accessible_name = `${fila.dato.texto}, color`;
        boton_.connect('key-focus-in', () => this._mostrar(boton_));
        boton_.connect('clicked', () => {
            mezcla.visible = !mezcla.visible;
        });
        // El tono se guarda aparte: en un gris o un negro no se puede deducir del color.
        let hsv = aHsv(fila.valor);
        const rieles = ['Tono', 'Saturación', 'Brillo'].map((nombre, i) => {
            const renglon = new St.Bin({style_class: 'skene-renglon', can_focus: true,
                reactive: true, track_hover: true, x_expand: true, accessible_name: nombre});
            const dentro = caja(HORIZONTAL, 12, {x_expand: true});
            dentro.add_child(new St.Label({text: nombre, width: 90}));
            const riel = this._riel(dentro, nombre, v => {
                hsv[i] = v;
                this._poner(fila, deHsv(hsv));
            }, 0.01);
            renglon.set_child(dentro);
            renglon.connect('key-focus-in', () => this._mostrar(renglon));
            this._pasos(renglon, riel.mover);
            mezcla.add_child(renglon);
            return riel;
        });
        fila.pintar = () => {
            muestra.style = `background-color: ${css(fila.valor)};`;
            if (deHsv(hsv) !== fila.valor)
                hsv = aHsv(fila.valor);
            rieles.forEach((r, i) => r.poner(hsv[i]));
        };
    }

    _texto(fila) {
        const cabeza = caja(VERTICAL, 4, {style_class: 'skene-renglon', x_expand: true});
        fila.rotulo = new St.Label({text: fila.dato.texto});
        entero(fila.rotulo);
        cabeza.add_child(fila.rotulo);
        const entrada = new St.Entry({style_class: 'skene-entrada', can_focus: true,
            x_expand: true, accessible_name: fila.dato.texto});
        entrada.clutter_text.max_length = 200;
        cabeza.add_child(entrada);
        const guardar = () => entrada.text !== fila.valor && this._poner(fila, entrada.text);
        entrada.clutter_text.connect('activate', guardar);
        entrada.clutter_text.connect('key-focus-out', () => this._muerto || guardar());
        entrada.clutter_text.connect('key-focus-in', () => this._mostrar(cabeza));
        fila.actor = cabeza;
        fila.pintar = () => {
            if (entrada.text !== fila.valor)
                entrada.text = `${fila.valor}`;
        };
    }

    _poner(fila, valor) {
        if (valor === fila.valor)
            return;
        fila.valor = valor;
        this._valores.set(fila.dato.clave, valor);
        this._repasar();
        this._porMandar.set(fila.dato.clave, valor);
        this._mandar();
    }

    _repasar() {
        let tocado = false;
        for (const f of this._filas) {
            f.actor.visible = !!f.dato.texto && cumple(f.dato.si, this._valores);
            if (!f.pintar)
                continue;
            f.pintar();
            const suyo = f.valor !== f.dato.normal;
            f.rotulo[suyo ? 'add_style_class_name' : 'remove_style_class_name']('skene-tocado');
            tocado ||= suyo;
        }
        this._deAutor.visible = tocado;
    }

    async _mandar() {
        if (this._mandando)
            return;
        this._mandando = true;
        let error = '';
        while (this._porMandar.size && !error) {
            const [clave, valor] = this._porMandar.entries().next().value;
            this._porMandar.delete(clave);
            try {
                await pedir(`cambia ${this._id}${clave ? ` ${clave} ${JSON.stringify(valor)}` : ''}`);
            } catch (e) {
                error = e.message;
            }
        }
        this._porMandar.clear();
        this._mandando = false;
        this._error = error;
        if (this._muerto)
            return;
        this._avisar();
        if (error)
            this._leer();
    }

    _restaurar() {
        for (const f of this._filas) {
            if (f.pintar) {
                f.valor = f.dato.normal;
                this._valores.set(f.dato.clave, f.valor);
            }
        }
        this._repasar();
        this._panel.navigate_focus(null, St.DirectionType.TAB_FORWARD, false);
        this._porMandar.clear();
        this._porMandar.set('', null);
        this._mandar();
    }

    _mostrar(actor) {
        const a = this._lista.vadjustment;
        const [, y] = actor.get_transformed_position();
        const [, y0] = this._rollo.get_transformed_position();
        const arriba = y - y0;
        const sobra = arriba + actor.height - this._rollo.height;
        if (arriba < 0)
            a.value += arriba - 8;
        else if (sobra > 0)
            a.value += sobra + 8;
    }

    tecla(evento) {
        const tecla = evento.get_key_symbol();
        const D = St.DirectionType;
        const rumbo = {
            [Clutter.KEY_Up]: D.UP, [Clutter.KEY_Down]: D.DOWN,
            [Clutter.KEY_Left]: D.LEFT, [Clutter.KEY_Right]: D.RIGHT,
            [Clutter.KEY_Tab]: D.TAB_FORWARD, [Clutter.KEY_ISO_Left_Tab]: D.TAB_BACKWARD,
        }[tecla];
        const foco = global.stage.get_key_focus();
        if (tecla === Clutter.KEY_Escape) {
            this._hacer.volver();
        } else if (tecla === Clutter.KEY_Delete || tecla === Clutter.KEY_BackSpace) {
            const fila = this._filas.find(f => f.pintar && f.actor.contains(foco));
            if (fila)
                this._poner(fila, fila.dato.normal);
        } else if (rumbo !== undefined) {
            this._panel.navigate_focus(this._panel.contains(foco) ? foco : null, rumbo, false);
        }
    }
}
