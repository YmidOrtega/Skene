// La extensión y su ventana de ajustes le hablan igual al servicio.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

Gio._promisify(Gio.SocketClient.prototype, 'connect_async');
Gio._promisify(Gio.OutputStream.prototype, 'write_bytes_async');
Gio._promisify(Gio.OutputStream.prototype, 'splice_async');

export const ENCHUFE = GLib.build_filenamev([GLib.get_user_runtime_dir(), 'skene.sock']);

export async function pedir(texto) {
    const cliente = new Gio.SocketClient({timeout: 60});
    const conexion = await cliente.connect_async(Gio.UnixSocketAddress.new(ENCHUFE), null);
    await conexion.get_output_stream().write_bytes_async(
        new GLib.Bytes(new TextEncoder().encode(`${texto}\n`)), GLib.PRIORITY_DEFAULT, null);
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
