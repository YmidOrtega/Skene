// Las imágenes del carrusel, ya en píxeles: GNOME solo las lee y las sube a la
// gráfica. Las que faltan las hace `revelar.js`, un proceso que vive mientras el
// carrusel está abierto. Las chicas quedan guardadas para la próxima.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {ATRIBUTO, nombre} from './nombre.js';

Gio._promisify(Gio.File.prototype, 'query_info_async');
Gio._promisify(Gio.File.prototype, 'load_bytes_async');

const CARPETA = GLib.build_filenamev([GLib.get_user_cache_dir(), 'skene']);

let adelantado = '';

const lanzar = tubos => Gio.Subprocess.new(['nice', '-n', '19', 'gjs', '-m',
    Gio.File.new_for_uri(import.meta.url).get_parent().get_child('revelar.js').get_path(),
    CARPETA], tubos);

const leer = async (archivo, ancho, alto) => {
    const [bytes] = await archivo.load_bytes_async(null);
    if (bytes.get_size() !== ancho * alto * 3)
        throw new Error('no mide lo que debe');
    return {bytes, ancho, alto};
};

export class Laboratorio {
    constructor() {
        this._esperan = new Map();
        this._vistas = 0;
    }

    cerrar() {
        this._proceso?.get_stdin_pipe().close(null);
        this._proceso = null;
        for (const {mal} of this._esperan.values())
            mal(new Error('se cerró el carrusel'));
        this._esperan.clear();
    }

    async chica(ruta, ancho, alto) {
        const ficha = await Gio.File.new_for_path(ruta)
            .query_info_async(ATRIBUTO, 0, GLib.PRIORITY_DEFAULT, null);
        const copia = Gio.File.new_for_path(
            GLib.build_filenamev([CARPETA, nombre(ruta, ficha, ancho, alto)]));
        try {
            return await leer(copia, ancho, alto);
        } catch {
            await this._revelar(ruta, ancho, alto, copia.get_path());
            return leer(copia, ancho, alto);
        }
    }

    async grande(ruta, ancho, alto) {
        const paso = Gio.File.new_for_path(GLib.build_filenamev(
            [GLib.get_user_runtime_dir(), `skene-vista-${++this._vistas}`]));
        await this._revelar(ruta, ancho, alto, paso.get_path());
        try {
            return await leer(paso, ancho, alto);
        } finally {
            paso.delete_async(GLib.PRIORITY_LOW, null, null);
        }
    }

    _revelar(ruta, ancho, alto, destino) {
        return new Promise((bien, mal) => {
            this._esperan.set(destino, {bien, mal});
            this._proceso ??= this._abrir();
            this._proceso.get_stdin_pipe().write_all(
                new TextEncoder().encode(`${[ruta, ancho, alto, destino].join('\t')}\n`), null);
        });
    }

    // Las que aún no has visto se hacen aparte y sin afán, aunque cierres el
    // carrusel: así recorrerlo entero no espera a ninguna.
    adelantar(rutas, ancho, alto) {
        const encargo = rutas.map(r => `${r}\t${ancho}\t${alto}\n`).join('');
        if (!encargo || encargo === adelantado)
            return;
        adelantado = encargo;
        lanzar(Gio.SubprocessFlags.STDIN_PIPE | Gio.SubprocessFlags.STDOUT_SILENCE |
            Gio.SubprocessFlags.STDERR_SILENCE).communicate_utf8_async(encargo, null, null);
    }

    _abrir() {
        const proceso = lanzar(Gio.SubprocessFlags.STDIN_PIPE | Gio.SubprocessFlags.STDOUT_PIPE |
            Gio.SubprocessFlags.STDERR_SILENCE);
        const salida = new Gio.DataInputStream({base_stream: proceso.get_stdout_pipe()});
        const oir = () => salida.read_line_async(GLib.PRIORITY_DEFAULT, null, (o, r) => {
            const [linea] = o.read_line_finish_utf8(r);
            if (linea === null) {
                if (this._proceso === proceso)
                    this.cerrar();
                return;
            }
            const fallo = linea.startsWith('mal ');
            const destino = fallo ? linea.slice(4) : linea;
            const quien = this._esperan.get(destino);
            this._esperan.delete(destino);
            if (fallo)
                quien?.mal(new Error('no se pudo abrir'));
            else
                quien?.bien();
            oir();
        });
        oir();
        return proceso;
    }
}
