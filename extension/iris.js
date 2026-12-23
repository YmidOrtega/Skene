import Cairo from 'cairo';
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {Recorte} from './versiones.js';

const TAU = 2 * Math.PI;
const ahora = () => GLib.get_monotonic_time() / 1e6;
const limitar = (v, max) => Math.min(max, Math.max(-max, v));
const rosa = [1, .38, .55], oro = [1, .76, .48], hielo = [1, .93, .89];
// Alturas del sello de Skene (docs/img/seal.json). El primer tramo es el de la red.
const SELLO = '4455533444544144555334443431445553344443414434446443433445414454645455465';
const azar = i => {
    const n = Math.sin(i * 37.719 + 12.77) * 43758.5453;
    return n - Math.floor(n);
};
const estrellas = Array.from({length: 158}, (_, i) =>
    [azar(i), azar(i + 203), azar(i + 417)]);

function disco(c, x, y, radio, color, alfa = 1) {
    c.setSourceRGBA(...color, alfa);
    c.arc(x, y, radio, 0, TAU);
    c.fill();
}

function aro(c, r, ancho, color, alfa, inicio = 0, fin = TAU) {
    c.setLineWidth(ancho);
    c.setSourceRGBA(...color, alfa);
    c.arc(0, 0, r, inicio, fin);
    c.stroke();
}

function luz(c, x, y, r, color, alfa) {
    const g = new Cairo.RadialGradient(x, y, 0, x, y, r);
    g.addColorStopRGBA(0, ...color, alfa);
    g.addColorStopRGBA(.42, ...color, alfa * .44);
    g.addColorStopRGBA(1, ...color, 0);
    c.setSource(g);
    c.rectangle(x - r, y - r, 2 * r, 2 * r);
    c.fill();
}

const INCLINA = -.28;
const grados = a => a * 180 / Math.PI;

function lamina(ancho, alto, pintar) {
    const area = new St.DrawingArea({width: ancho, height: alto});
    area.set_pivot_point(.5, .5);
    area.connect('repaint', () => {
        const c = area.get_context();
        try {
            c.translate(ancho / 2, alto / 2);
            pintar(c);
        } finally {
            c.$dispose();
        }
    });
    return area;
}

const Marea = GObject.registerClass({GTypeName: 'SkeneMarea'},
class Marea extends Recorte {
    receta() {
        return ['uniform float t;',
            `vec2 p = cogl_tex_coord_in[0].xy - 0.5;
             cogl_color_out *= 0.48 + 0.30 * cos(atan(p.x, -p.y) - ${INCLINA.toFixed(2)} - t);`];
    }
});

// Las estrellas laten por grupos: parecida distancia, parecido compás.
const GRUPOS = Array.from({length: 9}, (_, i) => ({
    lejos: (i % 3 + .5) / 3, fase: (Math.floor(i / 3) + .5) * TAU / 3, suyas: []}));
for (const estrella of estrellas) {
    const [u, , z] = estrella;
    GRUPOS[Math.floor(z * 3) + 3 * Math.floor((7 * u % TAU) / TAU * 3)].suyas.push(estrella);
}

function sello(c) {
    c.rotate(INCLINA);
    c.setLineWidth(.82);
    for (let i = 0; i < SELLO.length; i++) {
        c.setSourceRGBA(...(i < 13 ? rosa : hielo), 1);
        c.moveTo(0, -47);
        c.lineTo(0, -47 - Number(SELLO[i]));
        c.stroke();
        c.rotate(TAU / SELLO.length);
    }
}

function orbita(c, color, inicio) {
    c.rotate(INCLINA);
    c.scale(1, .22);
    aro(c, 74, 4, rosa, .22, inicio, inicio + Math.PI);
    aro(c, 74, 1.4, color, .96, inicio, inicio + Math.PI);
    aro(c, 81, .8, hielo, .42, inicio, inicio + Math.PI);
}

function hojas(c, color) {
    for (let i = 0; i < 8; i++) {
        c.rotate(TAU / 8);
        const grad = new Cairo.LinearGradient(8, -39, -12, -8);
        grad.addColorStopRGBA(0, ...color, .97);
        grad.addColorStopRGBA(.55, .73, .12, .29, .93);
        grad.addColorStopRGBA(1, .15, .035, .16, .75);
        c.setSource(grad);
        c.moveTo(0, -39);
        c.arc(0, 0, 39, -Math.PI / 2, -Math.PI / 4);
        c.curveTo(9, -31, -14, -13, -17, 3);
        c.curveTo(-18, -15, -10, -33, 0, -39);
        c.fill();
    }
}

function pupila(c, color) {
    disco(c, 0, 0, 24.5, [.046, .015, .067]);
    aro(c, 24, 4, rosa, .38);
    aro(c, 23.5, 1.5, hielo, .96);
    aro(c, 20.4, .75, color, .56);
    luz(c, -9, -11, 11, color, .58);
    disco(c, -9, -11, 2.7, hielo);
    disco(c, -4, -14, .95, hielo);
}

function firmamento(area) {
    const c = area.get_context();
    try {
        const [w, h] = area.get_surface_size();
        c.translate(w / 2, h / 2);
        luz(c, 0, -22, h * .63, [.39, .08, .22], .35);
        for (let i = 0; i < 740; i++) {
            const x = (azar(i) - .5) * w, y = (azar(1000 + i) - .5) * h;
            const z = azar(i + 2000);
            if (z > .972) {
                luz(c, x, y, 12, rosa, .3);
                c.setSourceRGBA(...hielo, .52);
                c.setLineWidth(.8);
                c.moveTo(x, y - 5);
                c.lineTo(x, y + 5);
                c.moveTo(x - 4, y);
                c.lineTo(x + 4, y);
                c.stroke();
            }
            disco(c, x, y, .4 + z * .92, i % 3 ? hielo : rosa, .14 + z ** 3 * .55);
        }
        c.rotate(-.28);
        c.scale(1, .33);
        for (const k of [.56, .575, .86])
            aro(c, w * k, 1.4, rosa, .11);
    } finally {
        c.$dispose();
    }
}

export class Iris {
    constructor(overlay, alto, opciones) {
        this._overlay = overlay;
        this._opciones = opciones;
        this._ajustes = St.Settings.get();
        this._alto = alto;
        this._area = new Clutter.Actor({clip_to_allocation: true});
        this._tocar = new St.Widget({reactive: true, track_hover: true,
            accessible_name: 'Iris: ajustes (F2)'});
        this._mapa = this._area.connect('notify::mapped', () => this._animar());
        this._area.connect('destroy', () => this.destroy());
        this._tocar.connect('button-press-event', (_a, e) => {
            if (e.get_button() === 1) {
                this._inicio = e.get_coords();
                this._arrastre = false;
            }
            return Clutter.EVENT_STOP;
        });
        this._tocar.connect('button-release-event', (_a, e) => {
            if (this._inicio && e.get_button() === 1) {
                this._inicio = null;
                if (this._arrastre)
                    this._lanzar();
                else
                    this.alternar();
            }
            return Clutter.EVENT_STOP;
        });
        this._t = this._pulso = this._x = this._y = this._mx = this._my = 0;
        this._foco = this._total = 0;
        this._giro = -10;
        this._sentido = 1;
        this._reloj = null;
        this._colocar(false);
        this._sesion = Main.sessionMode.connect('updated', () => this._animar());
        this._cambio = this._ajustes.connect('notify::enable-animations', () => this._animar());
        this._animar();
    }

    destroy() {
        if (!this._mapa)
            return;
        this._area.disconnect(this._mapa);
        this._mapa = 0;
        Main.sessionMode.disconnect(this._sesion);
        this._ajustes.disconnect(this._cambio);
        this._parar();
    }

    _parar() {
        this._reloj?.stop();
        this._reloj = null;
    }

    _animar() {
        this._parar();
        this._movimiento = this._ajustes.enable_animations;
        if (!this._area.mapped || Main.sessionMode.isLocked)
            return;
        this._mover();
        if (!this._movimiento)
            return;
        this._ultimo = ahora();
        this._reloj = new Clutter.Timeline({actor: this._area, duration: 1000, repeat_count: -1});
        this._reloj.connect('new-frame', () => {
            const tiempo = ahora();
            const dt = Math.min(.06, tiempo - this._ultimo);
            this._ultimo = tiempo;
            this._t += dt;
            this._paso(dt);
            this._mover();
        });
        this._reloj.start();
    }

    _paso(dt) {
        const [x, y] = global.get_pointer();
        const {x: ox, y: oy} = this._overlay;
        const suavidad = 1 - Math.exp(-dt * 12);
        const dx = x - ox - this._area.x - this._area.width / 2;
        const dy = y - oy - this._area.y - this._area.height / 2;
        this._mx += (Math.tanh(dx / 190) - this._mx) * suavidad;
        this._my += (Math.tanh(dy / 190) - this._my) * suavidad;
        if (this._inicio) {
            const [ix, iy] = this._inicio;
            this._arrastre ||= Math.hypot(x - ix, y - iy) > 5;
            this._x = limitar(x - ix, Math.max(0, this._area.width / 2 - this._area.height * .64));
            this._y = limitar(y - iy, this._area.height * .09);
        } else {
            const fase = this._t - this._giro;
            const vuelo = fase < 2.4 ? Math.sin(fase * Math.PI / 2.4) * Math.exp(-fase) : 0;
            this._x += (this._sentido * vuelo * this._area.width * .40 * Math.cos(fase * 7) - this._x) * suavidad;
            this._y += (vuelo * this._area.height * .31 * Math.sin(fase * 7) - this._y) * suavidad;
        }
    }

    _lanzar(sentido = this._x < 0 ? -1 : 1) {
        this._giro = this._pulso = this._t;
        this._sentido = sentido;
    }

    mostrar(foco, total, animado, titulo) {
        if (this._foco === foco && this._total === total && this._titulo === titulo &&
            this._color === (animado ? rosa : oro))
            return;
        // La primera selección llega del servicio, no es un cambio de fondo.
        if (this._movimiento && this._total && total && foco !== this._foco)
            this._lanzar(Math.sign(foco - this._foco));
        this._foco = foco;
        this._total = total;
        this._titulo = titulo;
        const color = animado ? rosa : oro;
        if (color !== this._color) {
            this._color = color;
            this._tenidas.forEach(a => a.queue_repaint());
        }
        this._pulso = this._t;
        this._ensartar();
        if (!this._reloj)
            this._mover();
    }

    _colocar(ampliado) {
        this.ampliado = ampliado;
        const o = this._overlay;
        const ancho = ampliado ? Math.min(940, o.width - 48) : Math.min(o.width, 4.8 * this._alto);
        const alto = ampliado ? Math.max(64, Math.min(300, o.height - 560)) : this._alto;
        const x = (o.width - ancho) / 2;
        const y = ampliado ? (o.height - alto - 400) / 2 + 20 : 38;
        this._area.set_position(Math.round(x), Math.round(y));
        this._area.set_size(ancho, alto);
        this._armar(ancho, alto);
        const lado = Math.max(44, Math.round(alto * .74));
        this._tocar.set_position(Math.round(x + (ancho - lado) / 2), Math.round(y + (alto - lado) / 2));
        this._tocar.set_size(lado, lado);
        o.add_child(this._area);
        o.add_child(this._tocar);
        if (!ampliado) {
            this._asa = this._opciones.asa(() => this.alternar());
            this._asa.y = Math.round(y + alto + 4);
            this._asa.add_constraint(new Clutter.AlignConstraint({
                source: o, align_axis: Clutter.AlignAxis.X_AXIS, factor: .5}));
            o.add_child(this._asa);
        }
    }

    toca(evento) {
        const actor = global.stage.get_event_actor(evento);
        return !!(this.ampliado ? this._panel : this._asa)?.contains(actor);
    }

    mover(direccion) {
        const foco = global.stage.get_key_focus();
        this._panel.navigate_focus(this._panel.contains(foco) ? foco : null, direccion, true);
    }

    alternar() {
        const o = this._overlay;
        this._inicio = null;
        for (const actor of [this._area, this._tocar])
            o.remove_child(actor);
        if (this.ampliado) {
            this._fondo.destroy();
            this._fondo = this._panel = null;
            this._colocar(false);
        } else {
            this._fondo = new St.Widget({reactive: true, style_class: 'skene-universo',
                width: o.width, height: o.height});
            o.add_child(this._fondo);
            this._asa.destroy();
            const fondo = new St.DrawingArea({width: o.width, height: o.height, reactive: true});
            fondo.connect('repaint', firmamento);
            this._fondo.add_child(fondo);
            fondo.connect('button-press-event', () => {
                this.alternar();
                return Clutter.EVENT_STOP;
            });
            this._colocar(true);
            const centro = (actor, y) => {
                actor.y = Math.round(y);
                actor.add_constraint(new Clutter.AlignConstraint({
                    source: o, align_axis: Clutter.AlignAxis.X_AXIS, factor: .5}));
                this._fondo.add_child(actor);
            };
            centro(new St.Label({style_class: 'skene-nombre', text: 'I R I S    /    S K E N E'}),
                this._area.y - 30);
            this._panel = this._opciones.panel();
            centro(this._panel, this._area.y + this._area.height + 12);
            centro(new St.Label({style_class: 'skene-indice',
                text: '← ↑ ↓ →    Moverte        Enter    Elegir        M    Silencio        Esc    Volver'}),
            o.height - 48);
            this._opciones.leer();
        }
        this._x = this._y = 0;
        this._giro = -10;
    }

    _armar(w, h) {
        this._area.destroy_all_children();
        this._escala = Math.min(w / 175, h / 139);
        this._cuentas = [];
        const k = this._escala;
        const color = () => this._color ?? rosa;
        const poner = (donde, ancho, alto, pintar) => {
            const a = lamina(ancho, alto, pintar);
            donde.add_child(a);
            return a;
        };
        const centrada = (radio, pintar) => {
            const lado = 2 * Math.ceil(radio * k);
            const a = poner(this._ojo, lado, lado, c => {
                c.scale(k, k);
                pintar(c);
            });
            a.set_position(-lado / 2, -lado / 2);
            return a;
        };

        this._mancha = poner(this._area, w, h, c => {
            c.scale(1, .48);
            luz(c, 0, 0, h * .98, rosa, .21);
        });
        this._estrellas = GRUPOS.map(({suyas}) => poner(this._area, w, h, c => {
            for (const [u, v, z] of suyas) {
                const alfa = .96 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v);
                const [x, y] = [(u - .5) * w, (v - .5) * h];
                if (z > .90)
                    luz(c, x, y, 7, color(), alfa * .42);
                disco(c, x, y, .45 + z * 1.18, z > .6 ? color() : hielo, alfa);
            }
        }));
        this._chispas = poner(this._area, w, h, c => {
            const p = this._destello;
            for (let i = 0; p > 0 && i < 24; i++) {
                const a = i * TAU / 24 + p * .7;
                const r = (1 - p) * (80 + 88 * azar(i)) + 30;
                disco(c, r * Math.cos(a), r * Math.sin(a) * .52, p * 1.5, hielo, p);
            }
        });

        this._ojo = new Clutter.Actor();
        this._area.add_child(this._ojo);
        this._halo = centrada(69, c => luz(c, 0, 0, 69, rosa, .76));
        this._marea = new Marea();
        centrada(54, sello).add_effect(this._marea);
        this._marca = centrada(53, c => {
            aro(c, 45, 1.2, color(), .9, -.20, .20);
            disco(c, 49, 0, 2.2, hielo);
        });
        this._atras = centrada(84, c => orbita(c, color(), Math.PI));
        centrada(43, c => {
            disco(c, 0, 0, 41, [.048, .023, .068]);
            aro(c, 40, 3.7, rosa, .28);
            aro(c, 40, 1, hielo, .88);
        });
        this._hojas = centrada(40, c => hojas(c, color()));
        this._pupila = centrada(27, c => pupila(c, color()));
        // Clutter gira antes de escalar; el párpado inclinado cierra al revés.
        this._parpado = new Clutter.Actor({rotation_angle_z: grados(INCLINA)});
        this._ojo.add_child(this._parpado);
        this._ojo.remove_child(this._pupila);
        this._parpado.add_child(this._pupila);
        const delante = centrada(84, c => orbita(c, color(), 0));
        this._elegida = centrada(11, c => {
            luz(c, 0, 0, 10, color(), 1);
            disco(c, 0, 0, 2.6, hielo, .98);
        });
        this._cuenta = () => centrada(2, c => disco(c, 0, 0, 1.25, color(), .98));
        this._tenidas = [...this._estrellas, this._marca, this._atras, this._hojas,
            this._pupila, delante, this._elegida];
        this._ensartar();
        this._mover();
    }

    _ensartar() {
        const n = Math.min(12, this._total);
        while (this._cuentas.length < n) {
            const a = this._cuenta();
            this._cuentas.push(a);
            this._tenidas.push(a);
        }
        this._marca.visible = this._elegida.visible = n > 0;
    }

    _mover() {
        const viva = this._movimiento;
        const {width: w, height: h} = this._area;
        const [t, mx, my] = viva ? [this._t, this._mx, this._my] : [1, 0, 0];
        const p = viva ? Math.max(0, 1 - (t - this._pulso) / .65) : 0;
        const nace = viva ? Math.min(1, t / .83) : 1;
        const k = this._escala;
        const total = this._total;

        this._mancha.translation_x = mx * 18;
        this._estrellas.forEach((a, i) => {
            const {lejos, fase} = GRUPOS[i];
            a.opacity = 255 * (.58 + .38 * Math.sin(fase + t * (1 + lejos))) / .96;
            a.set_translation(lejos * mx * 19, lejos * my * 12, 0);
        });
        if (p || this._destello) {
            this._destello = p;
            this._chispas.queue_repaint();
        }

        const crece = .36 + .64 * (1 - (1 - nace) ** 3);
        this._ojo.set_position(w / 2 + (viva ? this._x : 0), h / 2 + (viva ? this._y : 0));
        this._ojo.set_scale(crece, crece);
        this._halo.opacity = 255 * (.36 + p * .4) / .76;
        this._marea.medir({t});
        if (total)
            this._marca.rotation_angle_z = grados(TAU * this._foco / total - Math.PI / 2 + INCLINA);

        const parpadeo = Math.max(0, 1 - Math.abs(t % 5.7 - 4.8) * 7);
        const apertura = total ? (1 - parpadeo) * (1 - .34 * p) * nace : 0;
        this._hojas.rotation_angle_z = grados(t * .14 + (1 - apertura) * .76 + INCLINA);
        const [cos, sen] = [Math.cos(INCLINA), Math.sin(INCLINA)];
        const llevar = (a, x, y) => a.set_translation((x * cos - y * sen) * k, (x * sen + y * cos) * k, 0);
        this._pupila.set_translation(mx * 6 * k, my * 5 * k, 0);
        this._pupila.scale_y = Math.max(.035, apertura);

        const n = this._cuentas.length;
        const girar = (a, i) => {
            const ang = (i * TAU / n + t * .56) % TAU;
            const frente = ang < Math.PI;
            llevar(a, Math.cos(ang) * 74, Math.sin(ang) * 16.28);
            if (a._frente !== frente) {
                a._frente = frente;
                this._ojo.set_child_above_sibling(a, frente ? null : this._atras);
            }
        };
        this._cuentas.forEach((a, i) => {
            a.visible = i !== this._foco % 12;
            girar(a, i);
        });
        if (n)
            girar(this._elegida, this._foco % 12);
    }
}
