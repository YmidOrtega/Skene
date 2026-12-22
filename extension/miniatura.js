import GdkPixbuf from 'gi://GdkPixbuf';

const leer = (archivo, ancho, alto) => new Promise((bien, mal) => {
    archivo.read_async(0, null, (_a, r) => {
        try {
            const flujo = archivo.read_finish(r);
            GdkPixbuf.Pixbuf.new_from_stream_at_scale_async(flujo, ancho, alto, true, null, (_p, s) => {
                try {
                    bien(GdkPixbuf.Pixbuf.new_from_stream_finish(s));
                } catch (e) {
                    mal(e);
                }
                flujo.close_async(0, null, null);
            });
        } catch (e) {
            mal(e);
        }
    });
});

function guardar(imagen, archivo) {
    const [tipo, claves, valores] = imagen.get_has_alpha()
        ? ['png', [], []] : ['jpeg', ['quality'], ['88']];
    archivo.replace_async(null, false, 0, 0, null, (_a, r) => {
        try {
            const flujo = archivo.replace_finish(r);
            imagen.save_to_streamv_async(flujo, tipo, claves, valores, null, (_p, s) => {
                try {
                    GdkPixbuf.Pixbuf.save_to_stream_finish(s);
                } catch (e) {
                    console.debug(`skene: miniatura sin guardar: ${e.message}`);
                }
                flujo.close_async(0, null, null);
            });
        } catch (e) {
            console.debug(`skene: miniatura sin guardar: ${e.message}`);
        }
    });
}

// Decodifica en otro hilo: GNOME sigue pintando mientras tanto.
// La copia guardada se lee ya al tamaño de la tarjeta grande.
export async function miniatura(original, copia, ancho, alto, altoTarjeta) {
    try {
        return await leer(copia, ancho, altoTarjeta);
    } catch {
        const imagen = await leer(original, ancho, alto);
        guardar(imagen, copia);
        return imagen;
    }
}
