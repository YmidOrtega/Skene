// El reproductor de videos, en vueltas sin corte.
// Corre dentro de la caja con el `gjs` que trae GNOME; decodifica la gráfica.
// Por la entrada le llega 0 (pausa) o 1 (sigue): congelarlo en seco lo haría
// correr luego para alcanzar todo el tiempo perdido.
imports.gi.versions.Gst = '1.0';
imports.gi.versions.GstPbutils = '1.0';
const {Gio, GioUnix, GLib, Gst, GstPbutils} = imports.gi;
const System = imports.system;

const [ruta, nombre, suena] = ARGV;
GLib.set_prgname(nombre); // la extensión reconoce la ventana por esto
Gst.init(null);

// Esperar un audio que no viene dejaría el video quieto: se pregunta antes.
function traeAudio() {
    try {
        return GstPbutils.Discoverer.new(5 * Gst.SECOND)
            .discover_uri(GLib.filename_to_uri(ruta, null)).get_audio_streams().length > 0;
    } catch {
        return false;
    }
}

const formatos = ['h264', 'h265', 'vp8', 'vp9', 'av1'].map(f => `video/x-${f}`)
    .concat('video/mpeg').join(';');
const tubo = Gst.parse_launch(
    'filesrc name=archivo ! parsebin name=partes ' +
    `partes. ! ${formatos} ! queue ! decodebin ! queue max-size-buffers=3 ! ` +
    'videoconvert ! waylandsink fullscreen=true enable-last-sample=false' +
    // Mudo, el audio ni se decodifica.
    (suena && traeAudio() ? ' partes. ! audio/mpeg;audio/x-opus;audio/x-vorbis;audio/x-ac3;audio/x-flac ! ' +
        'queue ! decodebin ! audioconvert ! audioresample ! pulsesink' : ''));
tubo.get_by_name('archivo').location = ruta;

const saltar = banderas => tubo.seek(1, Gst.Format.TIME, banderas | Gst.SeekFlags.SEGMENT,
    Gst.SeekType.SET, 0, Gst.SeekType.NONE, -1);
const bus = tubo.get_bus();
let listo = false;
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
        System.exit(1);
    }
});
tubo.set_state(Gst.State.PLAYING);

const ordenes = new Gio.DataInputStream({base_stream: GioUnix.InputStream.new(0, false)});
const escuchar = () => ordenes.read_line_async(GLib.PRIORITY_DEFAULT, null, (o, r) => {
    const [linea] = o.read_line_finish_utf8(r);
    if (linea === null)
        System.exit(0);
    tubo.set_state(linea === '0' ? Gst.State.PAUSED : Gst.State.PLAYING);
    escuchar();
});
escuchar();
new GLib.MainLoop(null, false).run();
