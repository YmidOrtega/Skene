// Iris vive en el selector. No observa el escritorio ni necesita el servicio.
import Cairo from 'cairo';
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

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

function cielo(c, w, h, t, mx, my, pulso, color) {
    c.save();
    c.scale(1, .48);
    luz(c, mx * 18, 0, h * .98, rosa, .21);
    c.restore();
    for (const [u, v, z] of estrellas) {
        const borde = Math.sin(Math.PI * u) * Math.sin(Math.PI * v);
        const brillo = borde * (.58 + .38 * Math.sin(7 * u + t * (1 + z)));
        const x = (u - .5) * w + z * mx * 19;
        const y = (v - .5) * h + z * my * 12;
        if (z > .90)
            luz(c, x, y, 7, color, brillo * .42);
        disco(c, x, y, .45 + z * 1.18, z > .6 ? color : hielo, brillo);
    }
    if (pulso > 0) {
        for (let i = 0; i < 24; i++) {
            const a = i * TAU / 24 + pulso * .7;
            const r = (1 - pulso) * (80 + 88 * azar(i)) + 30;
            disco(c, r * Math.cos(a), r * Math.sin(a) * .52, pulso * 1.5, hielo, pulso);
        }
    }
}

// Diafragma de ocho hojas entre dos arcos de luz. La selección viaja por el sello.
function ojo(c, t, apertura, mx, my, color, foco, total, pulso) {
    luz(c, 0, 0, 69, rosa, .36 + pulso * .4);
    c.save();
    c.rotate(-.28);
    for (let i = 0; i < SELLO.length; i++) {
        const a = TAU * i / SELLO.length;
        c.setSourceRGBA(...(i < 13 ? rosa : hielo), .48 + .30 * Math.cos(a - t));
        c.setLineWidth(.82);
        c.moveTo(0, -47);
        c.lineTo(0, -47 - Number(SELLO[i]));
        c.stroke();
        c.rotate(TAU / SELLO.length);
    }
    if (total) {
        const a = TAU * foco / total - Math.PI / 2;
        aro(c, 45, 1.2, color, .9, a - .20, a + .20);
        disco(c, 49 * Math.cos(a), 49 * Math.sin(a), 2.2, hielo);
    }
    // La órbita pasa primero detrás y después delante de las hojas.
    const orbita = frente => {
        c.save();
        c.scale(1, .22);
        const a = frente ? 0 : Math.PI;
        aro(c, 74, 4, rosa, .22, a, a + Math.PI);
        aro(c, 74, 1.4, color, .96, a, a + Math.PI);
        aro(c, 81, .8, hielo, .42, a, a + Math.PI);
        c.restore();
        for (let i = 0; i < Math.min(12, total); i++) {
            const ang = (i * TAU / Math.min(12, total) + t * .56) % TAU;
            if ((ang < Math.PI) !== frente)
                continue;
            const x = Math.cos(ang) * 74, y = Math.sin(ang) * 16.28;
            const elegido = i === foco % 12;
            if (elegido)
                luz(c, x, y, 10, color, 1);
            disco(c, x, y, elegido ? 2.6 : 1.25, elegido ? hielo : color, .98);
        }
    };
    orbita(false);
    disco(c, 0, 0, 41, [.048, .023, .068]);
    aro(c, 40, 3.7, rosa, .28);
    aro(c, 40, 1, hielo, .88);
    c.save();
    c.rotate(t * .14 + (1 - apertura) * .76);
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
    c.restore();
    c.save();
    c.translate(mx * 6, my * 5);
    c.scale(1, Math.max(.035, apertura));
    disco(c, 0, 0, 24.5, [.046, .015, .067]);
    aro(c, 24, 4, rosa, .38);
    aro(c, 23.5, 1.5, hielo, .96);
    aro(c, 20.4, .75, color, .56);
    luz(c, -9, -11, 11, color, .58);
    disco(c, -9, -11, 2.7, hielo);
    disco(c, -4, -14, .95, hielo);
    c.restore();
    orbita(true);
    c.restore();
}

// La capa lejana se pinta una vez, no en cada fotograma de la órbita.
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
        this._area = new St.DrawingArea();
        this._area.connect('repaint', () => this._dibujar());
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
        // Cada apertura crea un Iris. El nacimiento empieza en su primer fotograma.
        this._t = this._pulso = this._x = this._y = this._mx = this._my = 0;
        this._foco = this._total = 0;
        this._giro = -10;
        this._sentido = 1;
        this._reloj = 0;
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
        if (this._reloj)
            GLib.source_remove(this._reloj);
        this._reloj = 0;
    }

    _animar() {
        this._parar();
        this._movimiento = this._ajustes.enable_animations;
        if (!this._area.mapped || Main.sessionMode.isLocked)
            return;
        this._area.queue_repaint();
        if (!this._movimiento)
            return;
        this._ultimo = ahora();
        this._reloj = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 33, () => {
            const tiempo = ahora();
            const dt = Math.min(.06, tiempo - this._ultimo);
            this._ultimo = tiempo;
            this._t += dt;
            this._paso(dt);
            this._area.queue_repaint();
            return GLib.SOURCE_CONTINUE;
        });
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
        this._color = animado ? rosa : oro;
        this._pulso = this._t;
        this._area.queue_repaint();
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
        const lado = Math.max(44, Math.round(alto * .74));
        this._tocar.set_position(Math.round(x + (ancho - lado) / 2), Math.round(y + (alto - lado) / 2));
        this._tocar.set_size(lado, lado);
        o.add_child(this._area);
        o.add_child(this._tocar);
        // Dice en voz baja que aquí se toca.
        if (!ampliado) {
            this._asa = this._opciones.asa(() => this.alternar());
            this._asa.y = Math.round(y + alto + 4);
            this._asa.add_constraint(new Clutter.AlignConstraint({
                source: o, align_axis: Clutter.AlignAxis.X_AXIS, factor: .5}));
            o.add_child(this._asa);
        }
    }

    // Un clic sobre los botones es de ellos, no del carrusel.
    toca(evento) {
        const actor = global.stage.get_event_actor(evento);
        return !!(this.ampliado ? this._panel : this._asa)?.contains(actor);
    }

    // Las flechas y Tab recorren las opciones.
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

    _dibujar() {
        const c = this._area.get_context();
        try {
            const [w, h] = this._area.get_surface_size();
            const t = this._movimiento ? this._t : 1;
            const p = this._movimiento ? Math.max(0, 1 - (t - this._pulso) / .65) : 0;
            const nace = this._movimiento ? Math.min(1, t / .83) : 1;
            const mx = this._movimiento ? this._mx : 0, my = this._movimiento ? this._my : 0;
            const color = this._color ?? rosa;
            c.translate(w / 2, h / 2);
            cielo(c, w, h, t, mx, my, p, color);
            if (this._movimiento)
                c.translate(this._x, this._y);
            const escala = Math.min(w / 175, h / 139) * (.36 + .64 * (1 - (1 - nace) ** 3));
            c.scale(escala, escala);
            const parpadeo = Math.max(0, 1 - Math.abs(t % 5.7 - 4.8) * 7);
            const apertura = this._total ? (1 - parpadeo) * (1 - .34 * p) * nace : 0;
            ojo(c, t, apertura, mx, my, color, this._foco, this._total, p);
        } finally {
            c.$dispose();
        }
    }
}
