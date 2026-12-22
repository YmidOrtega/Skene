// Lo que se ajusta desde Iris: el cambio solo, el sonido y la pausa.

import Clutter from 'gi://Clutter';
import St from 'gi://St';

import {pedir} from './servicio.js';

const PLAZOS = [['', 'Nunca'], ['15m', '15 min'], ['30m', '30 min'],
    ['1h', '1 hora'], ['3h', '3 horas'], ['1d', '1 día']];

// Sirve en todos los GNOME: St.BoxLayout cambió `vertical` por `orientation`.
const caja = (orientation, spacing, props = {}) => new St.Widget({
    layout_manager: new Clutter.BoxLayout({orientation, spacing}), ...props});
const {HORIZONTAL, VERTICAL} = Clutter.Orientation;

function boton(texto, icono, accion, estilo = 'skene-boton') {
    const b = new St.Button({style_class: estilo, can_focus: true, reactive: true,
        track_hover: true, accessible_name: texto});
    const dentro = caja(HORIZONTAL, 8);
    if (icono)
        dentro.add_child(new St.Icon({icon_name: icono, style_class: 'skene-icono'}));
    b._texto = new St.Label({text: texto, y_align: Clutter.ActorAlign.CENTER});
    dentro.add_child(b._texto);
    b.set_child(dentro);
    b.connect('clicked', accion);
    return b;
}

export class Opciones {
    // `hacer`: ajustes() abre la ventana de GNOME, otro() cierra y pone otro.
    constructor(hacer) {
        this._hacer = hacer;
        this._hay = null;
        this._oyentes = new Set();
    }

    destroy() {
        this._oyentes.clear();
    }

    async leer() {
        try {
            const texto = await pedir('ajustes');
            this._hay = Object.fromEntries(texto.split('\n').map(l => l.split('\t')));
            this._aviso = '';
        } catch {
            this._hay = null;
            this._aviso = 'El servicio de Skene no responde: systemctl --user restart skene';
        }
        this._contar();
    }

    async _mandar(orden) {
        let error = '';
        try {
            await pedir(orden);
        } catch (e) {
            error = e.message;
        }
        await this.leer();
        if (error) {
            this._aviso = error;
            this._contar();
        }
    }

    _contar() {
        for (const oyente of this._oyentes)
            oyente();
    }

    // Pinta el actor ahora y cada vez que algo cambie, mientras exista.
    _seguir(actor, pintar) {
        this._oyentes.add(pintar);
        actor.connect('destroy', () => this._oyentes.delete(pintar));
        pintar();
    }

    get _suena() {
        return this._hay?.sonido !== 'no';
    }

    silenciar() {
        if (this._hay)
            this._mandar(`sonido ${this._suena ? 'no' : 'si'}`);
    }

    // Lo que se ve bajo Iris sin haberla abierto.
    asa(abrir) {
        const fila = caja(HORIZONTAL, 8, {reactive: true});
        fila.add_child(boton('Ajustes', 'emblem-system-symbolic', abrir, 'skene-asa'));
        const sonido = new St.Button({style_class: 'skene-asa', can_focus: true, reactive: true,
            track_hover: true});
        const icono = new St.Icon({style_class: 'skene-icono'});
        sonido.set_child(icono);
        sonido.connect('clicked', () => this.silenciar());
        fila.add_child(sonido);
        this._seguir(fila, () => {
            icono.icon_name = this._suena
                ? 'audio-volume-high-symbolic' : 'audio-volume-muted-symbolic';
            sonido.accessible_name = this._suena ? 'Silenciar el fondo' : 'Devolver el sonido';
            sonido.visible = !!this._hay;
        });
        return fila;
    }

    panel() {
        const p = caja(VERTICAL, 12, {style_class: 'skene-opciones', reactive: true});
        const grupo = (titulo, nota) => {
            const cabeza = caja(HORIZONTAL, 12);
            cabeza.add_child(new St.Label({text: titulo, style_class: 'skene-titulo'}));
            const pie = new St.Label({text: nota, style_class: 'skene-indice'});
            cabeza.add_child(pie);
            p.add_child(cabeza);
            const fila = caja(HORIZONTAL, 8, {style_class: 'skene-fila'});
            p.add_child(fila);
            return [fila, pie];
        };

        const [plazos, pie] = grupo('Cambiar solo', '');
        const chips = new Map();
        const plazo = (clave, nombre) => {
            const b = boton(nombre, null, () => {
                const palabras = this._rota[1];
                this._mandar(clave ? `rota ${clave} ${palabras}`.trim() : 'rota no');
            });
            chips.set(clave, b);
            plazos.add_child(b);
        };
        PLAZOS.forEach(par => plazo(...par));

        const [sonidos] = grupo('Sonido del fondo', 'En silencio, igual baila con tu música');
        const suena = boton('Con sonido', 'audio-volume-high-symbolic',
            () => this._suena || this.silenciar());
        const calla = boton('Silencio', 'audio-volume-muted-symbolic',
            () => this._suena && this.silenciar());
        [suena, calla].forEach(b => sonidos.add_child(b));

        const [fondo] = grupo('Fondo animado', '');
        const pausa = boton('Pausar', null,
            () => this._mandar(this._hay?.pausa === 'si' ? 'sigue' : 'pausa'));
        fondo.add_child(boton('Otro al azar', null, this._hacer.otro));
        fondo.add_child(pausa);
        fondo.add_child(boton('Carpeta y atajo…', null, this._hacer.ajustes));

        const aviso = new St.Label({style_class: 'skene-aviso'});
        p.add_child(aviso);
        const marcar = (b, si) => {
            b[si ? 'add_style_pseudo_class' : 'remove_style_pseudo_class']('checked');
            b.accessible_name = si ? `${b._texto.text}, elegido` : b._texto.text;
        };
        this._seguir(p, () => {
            const [clave, palabras] = this._rota;
            // Un plazo puesto desde la terminal también tiene su botón.
            if (!chips.has(clave))
                plazo(clave, clave);
            chips.forEach((b, c) => marcar(b, !!this._hay && c === clave));
            pie.text = palabras ? `Solo entre los que dicen «${palabras}»`
                : 'Cuando una ventana tape el escritorio: al volver, encuentras otro';
            marcar(suena, !!this._hay && this._suena);
            marcar(calla, !!this._hay && !this._suena);
            pausa._texto.text = this._hay?.pausa === 'si' ? 'Seguir' : 'Pausar';
            pausa.accessible_name = pausa._texto.text;
            // Sin un animado puesto no hay qué pausar.
            pausa.visible = !!this._hay?.pausa;
            aviso.text = this._aviso || this._hay?.falta || '';
            aviso.visible = !!aviso.text;
        });
        return p;
    }

    get _rota() {
        const texto = this._hay?.rota ?? '';
        const corte = `${texto} `.indexOf(' ');
        return [texto.slice(0, corte), texto.slice(corte).trim()];
    }
}
