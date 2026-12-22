// Cuenta al servicio dónde va el cursor mientras pasa por el escritorio, para
// las escenas que lo siguen. Con el cursor quieto no hace nada: GNOME deja de
// mirar tras un segundo.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {getPointerWatcher} from 'resource:///org/gnome/shell/ui/pointerWatcher.js';

const CADA_MS = 33; // los 30 cuadros por segundo del motor

export class Raton {
    constructor(libre) {
        this._libre = libre;
        this._vigia = null;
        this._conexion = null;
    }

    destroy() {
        this.seguir(false);
    }

    seguir(si) {
        if (si === !!this._vigia)
            return;
        if (si) {
            this._vigia = getPointerWatcher().addWatch(CADA_MS, (x, y) => this._contar(x, y));
        } else {
            this._vigia.remove();
            this._vigia = null;
            this._colgar();
        }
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
