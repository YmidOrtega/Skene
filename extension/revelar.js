// Corre aparte, no dentro de GNOME: abrir una imagen grande ahí lo hace tropezar,
// y las miniaturas de los animados las hacen desconocidos.
// Recibe `ruta ancho alto destino` separados por tabulador y deja en el destino los
// píxeles crudos, RGB, recortados al centro. Contesta el destino, o `mal destino`.
// Sin destino es un encargo sin afán: va de a dos y termina aunque nadie espere.

import GdkPixbuf from 'gi://GdkPixbuf';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import System from 'system';

import {ATRIBUTO, nombre} from './nombre.js';

const A_LA_VEZ = 6;
const SIN_AFAN = 2;
const FONDO = 0x17171dff;

const entrada = new Gio.DataInputStream({
    base_stream: Gio.File.new_for_path('/dev/stdin').read(null)});
const pendientes = [], encargos = [];
let andando = 0, fin = false;

const abrir = (ruta, ancho, alto) => new Promise((bien, mal) => {
    const [, w, h] = GdkPixbuf.Pixbuf.get_file_info(ruta);
    const k = w && h ? Math.max(ancho / w, alto / h) : 0;
    const flujo = Gio.File.new_for_path(ruta).read(null);
    GdkPixbuf.Pixbuf.new_from_stream_at_scale_async(flujo,
        k ? Math.max(ancho, Math.round(w * k)) : ancho, k ? Math.max(alto, Math.round(h * k)) : alto,
        false, null, (_p, r) => {
            try {
                bien(GdkPixbuf.Pixbuf.new_from_stream_finish(r));
            } catch (e) {
                mal(e);
            }
        });
});

async function revelar([ruta, ancho, alto, destino]) {
    [ancho, alto] = [Number(ancho), Number(alto)];
    const imagen = await abrir(ruta, ancho, alto);
    const [x, y] = [(imagen.get_width() - ancho) >> 1, (imagen.get_height() - alto) >> 1];
    // En un lienzo nuevo las filas quedan justas: una copia hereda las de la grande.
    const lienzo = GdkPixbuf.Pixbuf.new(GdkPixbuf.Colorspace.RGB, false, 8, ancho, alto);
    lienzo.fill(FONDO);
    if (imagen.get_has_alpha()) {
        imagen.composite(lienzo, 0, 0, ancho, alto, -x, -y, 1, 1,
            GdkPixbuf.InterpType.NEAREST, 255);
    } else {
        imagen.copy_area(x, y, ancho, alto, lienzo, 0, 0);
    }
    // Con un nombre provisional: nadie lee una a medio escribir.
    const archivo = Gio.File.new_for_path(destino);
    archivo.replace_contents(lienzo.get_pixels(), null, false,
        Gio.FileCreateFlags.PRIVATE | Gio.FileCreateFlags.REPLACE_DESTINATION, null);
}

async function cumplir([ruta, ancho, alto]) {
    const ficha = Gio.File.new_for_path(ruta).query_info(ATRIBUTO, 0, null);
    const destino = GLib.build_filenamev([ARGV[0], nombre(ruta, ficha, ancho, alto)]);
    if (!GLib.file_test(destino, GLib.FileTest.EXISTS))
        await revelar([ruta, ancho, alto, destino]);
}

function seguir() {
    while (andando < SIN_AFAN && encargos.length && !pendientes.length) {
        andando++;
        cumplir(encargos.shift()).catch(e => printerr(e.message)).finally(() => {
            andando--;
            seguir();
        });
    }
    while (andando < A_LA_VEZ && pendientes.length) {
        const pedido = pendientes.pop();
        andando++;
        revelar(pedido).then(() => print(pedido[3]), e => {
            printerr(`${pedido[0]}: ${e.message}`);
            print(`mal ${pedido[3]}`);
        }).finally(() => {
            andando--;
            seguir();
        });
    }
    if (fin && !andando && !encargos.length)
        System.exit(0);
}

const escuchar = () => entrada.read_line_async(GLib.PRIORITY_HIGH, null, (o, r) => {
    const [linea] = o.read_line_finish_utf8(r);
    if (linea === null) {
        fin = true;
        pendientes.length = 0;
    } else {
        const pedido = linea.split('\t');
        (pedido.length > 3 ? pendientes : encargos).push(pedido);
        escuchar();
    }
    seguir();
});
GLib.mkdir_with_parents(ARGV[0], 0o700);
escuchar();
new GLib.MainLoop(null, false).run();
