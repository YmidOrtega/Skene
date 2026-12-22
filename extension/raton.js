// Cuenta al servicio dónde va el cursor mientras pasa por el escritorio, para
// las escenas que lo siguen. Con el cursor quieto no hace nada, y en movimiento
// solo oye un aviso por cuadro, por rápido que sea tu ratón.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {rastreador} from './versiones.js';

const CADA_MS = 33; // los 30 cuadros por segundo del motor

export class Raton {
    constructor(libre) {
        this._libre = libre;
        this._sigue = false;
        this._conexion = null;
    }

    destroy() {
        this.seguir(false);
    }

    seguir(si) {
        if (si === this._sigue)
            return;
        this._sigue = si;
        this._cursor ??= rastreador();
        if (si) {
            this._esperar();
        } else {
            this._callar();
            this._colgar();
        }
    }

    _esperar() {
        this._oido = this._cursor.connect('position-invalidated', () => {
            this._callar();
            this._pausa = GLib.timeout_add(GLib.PRIORITY_DEFAULT, CADA_MS, () => {
                this._pausa = 0;
                const [x, y] = global.get_pointer();
                this._contar(x, y);
                this._esperar();
                return GLib.SOURCE_REMOVE;
            });
        });
    }

    _callar() {
        if (this._oido)
            this._cursor.disconnect(this._oido);
        if (this._pausa)
            GLib.source_remove(this._pausa);
        this._oido = this._pausa = 0;
    }

    _colgar() {
        this._conexion?.close();
        this._conexion = null;
    }

    _contar(x, y) {
        if (!this._libre(x, y))
            return;
        try {
            this._conexion ??= this._llamar();
            this._conexion.send(new TextEncoder().encode(`${Math.round(x)} ${Math.round(y)}\n`), null);
        } catch (e) {
            // Si va lento se salta el punto; si se cayó, el próximo reintenta.
            if (!e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.WOULD_BLOCK))
                this._colgar();
        }
    }

    _llamar() {
        const s = Gio.Socket.new(Gio.SocketFamily.UNIX, Gio.SocketType.STREAM, Gio.SocketProtocol.DEFAULT);
        s.connect(Gio.UnixSocketAddress.new(
            GLib.build_filenamev([GLib.get_user_runtime_dir(), 'skene.sock'])), null);
        s.blocking = false;
        s.send(new TextEncoder().encode('raton\n'), null);
        return s;
    }
}
