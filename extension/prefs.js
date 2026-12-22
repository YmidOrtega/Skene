import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {pedir} from './servicio.js';

const ATAJO = '<Super><Shift>w';
const PLAZOS = [['', 'Nunca'], ['15m', 'Cada 15 minutos'], ['30m', 'Cada 30 minutos'],
    ['1h', 'Cada hora'], ['3h', 'Cada 3 horas'], ['1d', 'Cada día']];

export default class Ajustes extends ExtensionPreferences {
    async fillPreferencesWindow(ventana) {
        const pagina = new Adw.PreferencesPage();
        ventana.add(pagina);
        const avisar = e => ventana.add_toast(new Adw.Toast({title: e.message}));
        const mandar = orden => pedir(orden).catch(avisar);

        let hay;
        try {
            hay = Object.fromEntries((await pedir('ajustes')).split('\n').map(l => l.split('\t')));
        } catch {
            const grupo = new Adw.PreferencesGroup({
                title: 'El servicio de Skene no responde',
                description: 'Ábrelo con: systemctl --user restart skene',
            });
            pagina.add(grupo);
            return;
        }
        if (hay.falta)
            pagina.add(new Adw.PreferencesGroup({title: 'Falta algo', description: hay.falta}));

        const cambio = new Adw.PreferencesGroup({
            title: 'Cambiar solo',
            description: 'Cambia cuando una ventana tapa el escritorio: al volver, encuentras otro.',
        });
        pagina.add(cambio);
        const corte = `${hay.rota} `.indexOf(' ');
        const plazo = hay.rota.slice(0, corte);
        // Un plazo puesto desde la terminal también cabe en la lista.
        const plazos = PLAZOS.some(([p]) => p === plazo) ? PLAZOS : [...PLAZOS, [plazo, plazo]];
        const cada = new Adw.ComboRow({
            title: 'Cada cuánto',
            model: Gtk.StringList.new(plazos.map(([, nombre]) => nombre)),
            selected: plazos.findIndex(([p]) => p === plazo),
        });
        const entre = new Adw.EntryRow({
            title: 'Solo los que digan (vacío: todos)',
            text: hay.rota.slice(corte).trim(),
            show_apply_button: true,
        });
        const rotar = () => {
            const p = plazos[cada.selected][0];
            entre.sensitive = !!p;
            return p ? `rota ${p} ${entre.text}` : 'rota no';
        };
        rotar();
        cada.connect('notify::selected', () => mandar(rotar()));
        entre.connect('apply', () => mandar(rotar()));
        cambio.add(cada);
        cambio.add(entre);

        const resto = new Adw.PreferencesGroup();
        pagina.add(resto);
        const sonido = new Adw.SwitchRow({
            title: 'Sonido del fondo',
            subtitle: 'Apagado, las escenas igual bailan con tu música',
            active: hay.sonido === 'si',
        });
        sonido.connect('notify::active', () => mandar(`sonido ${sonido.active ? 'si' : 'no'}`));
        resto.add(sonido);

        const carpeta = new Adw.ActionRow({
            title: 'Carpeta de tus imágenes', subtitle: hay.imagenes, activatable: true});
        carpeta.add_suffix(new Gtk.Image({icon_name: 'folder-open-symbolic'}));
        carpeta.connect('activated', () => {
            const dialogo = new Gtk.FileDialog({
                initial_folder: Gio.File.new_for_path(carpeta.subtitle)});
            dialogo.select_folder(ventana, null, (_d, r) => {
                let ruta;
                try {
                    ruta = dialogo.select_folder_finish(r).get_path();
                } catch {
                    return; // cancelado
                }
                carpeta.subtitle = ruta;
                mandar(`imagenes ${ruta}`);
            });
        });
        resto.add(carpeta);

        const atajo = new Adw.EntryRow({
            title: 'Atajo del carrusel', text: hay.atajo || ATAJO, show_apply_button: true});
        atajo.connect('apply', () => {
            const [vale, tecla] = Gtk.accelerator_parse(atajo.text);
            if (vale && tecla)
                mandar(`atajo ${atajo.text}`);
            else
                avisar(new Error('Escríbelo así: <Super><Shift>w'));
        });
        resto.add(atajo);
    }
}
