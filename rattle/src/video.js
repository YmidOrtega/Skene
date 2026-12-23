// Por la entrada le llega 0 (pausa) o 1 (sigue): congelarlo en seco lo haría
// correr luego para alcanzar todo el tiempo perdido.
imports.gi.versions.Gst = '1.0';
imports.gi.versions.GstPbutils = '1.0';
const {Gio, GLib, Gst, GstPbutils} = imports.gi;
const System = imports.system;
// Antes de GNOME 46 vivía dentro de Gio.
const EntradaUnix = (() => {
    try {
        return imports.gi.GioUnix.InputStream;
    } catch {
        return Gio.UnixInputStream;
    }
})();

const [ruta, nombre, pantallaAncho, pantallaAlto, suena] = ARGV;
GLib.set_prgname(nombre);
Gst.init(null);

// Lo que hay que saber antes: esperar un audio que no viene lo dejaría quieto, y
// una imagen mayor que la pantalla es trabajo que nadie ve.
const ficha = (() => {
    try {
        return GstPbutils.Discoverer.new(5 * Gst.SECOND)
            .discover_uri(GLib.filename_to_uri(ruta, null));
    } catch {
        return null;
    }
})();

// Encoge hasta caber en la pantalla, sin deformar: GNOME no pinta lo que se sale
// de ella. Si no mide igual, la extensión la agranda hasta cubrirla.
function medida() {
    const v = ficha?.get_video_streams()[0];
    if (!v)
        return '';
    const [ancho, alto] = [v.get_width(), v.get_height()];
    const k = Math.min(Number(pantallaAncho) / ancho, Number(pantallaAlto) / alto);
    if (!(k < 1))
        return '';
    const par = n => 2 * Math.round(n * k / 2);
    return `glcolorscale ! video/x-raw(memory:GLMemory),width=${par(ancho)},height=${par(alto)} ! `;
}

const formatos = ['h264', 'h265', 'vp8', 'vp9', 'av1'].map(f => `video/x-${f}`)
    .concat('video/mpeg').join(';');
// La imagen no sale de la gráfica: bajarla y volverla a subir costaba casi todo.
// El llano es para lo que la gráfica no sabe decodificar: lo hace el procesador.
const salida = `glcolorconvert ! ${medida()}glimagesinkelement enable-last-sample=false`;
const EN_GPU = `decodebin ! video/x-raw(memory:GLMemory) ! queue max-size-buffers=2 ! ${salida}`;
const LLANO = `decodebin ! queue max-size-buffers=2 ! videoconvert ! ` +
    `video/x-raw,format=NV12 ! glupload ! ${salida}`;
const AUDIO = suena && ficha?.get_audio_streams().length
    ? ' partes. ! audio/mpeg;audio/x-opus;audio/x-vorbis;audio/x-ac3;audio/x-flac ! ' +
      'queue ! decodebin ! audioconvert ! audioresample ! pulsesink'
    : '';

let tubo = null, listo = false, quieto = false;

const saltar = banderas => tubo.seek(1, Gst.Format.TIME, banderas | Gst.SeekFlags.SEGMENT,
    Gst.SeekType.SET, 0, Gst.SeekType.NONE, -1);
const andar = () => tubo.set_state(quieto ? Gst.State.PAUSED : Gst.State.PLAYING);

function abrir(camino) {
    tubo = Gst.parse_launch('filesrc name=archivo ! parsebin name=partes ' +
        `partes. ! ${formatos} ! queue ! ${camino}${AUDIO}`);
    tubo.get_by_name('archivo').location = ruta;
    const bus = tubo.get_bus();
    bus.add_signal_watch();
    bus.connect('message', (_bus, m) => {
        switch (m.type) {
        case Gst.MessageType.ASYNC_DONE:
            // Desde aquí cada final avisa sin vaciar la ventana.
            if (!listo)
                saltar(Gst.SeekFlags.FLUSH);
            listo = true;
            break;
        case Gst.MessageType.SEGMENT_DONE:
            saltar(Gst.SeekFlags.NONE);
            break;
        case Gst.MessageType.EOS:
            saltar(Gst.SeekFlags.FLUSH);
            break;
        case Gst.MessageType.ERROR:
            printerr(...m.parse_error());
            if (listo || camino === LLANO)
                System.exit(1);
            printerr('sin camino directo por la gráfica: voy por el llano');
            bus.remove_signal_watch();
            tubo.set_state(Gst.State.NULL);
            abrir(LLANO);
        }
    });
    andar();
}
abrir(EN_GPU);

const ordenes = new Gio.DataInputStream({base_stream: EntradaUnix.new(0, false)});
const escuchar = () => ordenes.read_line_async(GLib.PRIORITY_DEFAULT, null, (o, r) => {
    const [linea] = o.read_line_finish_utf8(r);
    if (linea === null)
        System.exit(0);
    quieto = linea === '0';
    andar();
    escuchar();
});
escuchar();
new GLib.MainLoop(null, false).run();
