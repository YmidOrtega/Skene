import GLib from 'gi://GLib';

export const ATRIBUTO = 'time::modified';

export const nombre = (ruta, ficha, ancho, alto) =>
    GLib.compute_checksum_for_string(GLib.ChecksumType.SHA256,
        `${ruta}|${ficha.get_attribute_uint64(ATRIBUTO)}|${ancho}x${alto}`, -1);
