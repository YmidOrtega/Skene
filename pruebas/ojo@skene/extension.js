// Solo vive en el GNOME aislado de las pruebas: nunca se instala.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const XML = `<node><interface name="skene.Ojo"><method name="Ver">
<arg type="s" direction="in"/><arg type="s" direction="out"/></method></interface></node>`;

export default class Ojo extends Extension {
    enable() {
        this._bus = Gio.DBusExportedObject.wrapJSObject(XML, this);
        this._bus.export(Gio.DBus.session, '/skene/Ojo');
        this._nombre = Gio.bus_own_name_on_connection(Gio.DBus.session, 'skene.Ojo', 0, null, null);
    }
    disable() {
        this._bus.unexport();
        Gio.bus_unown_name(this._nombre);
    }
    async VerAsync([js], llamada) {
        let r;
        try {
            const foto = async ruta => {
                const s = Gio.File.new_for_path(ruta).replace(null, false, 0, null);
                await new Promise((bien, mal) => new Shell.Screenshot().screenshot(false, s, (o, res) => {
                    try { bien(o.screenshot_finish(res)); } catch (e) { mal(e); }
                }));
                s.close(null);
                return ruta;
            };
            const skene = Main.extensionManager.lookup('skene@ymid')?.stateObj;
            const F = Object.getPrototypeOf(async function () {}).constructor;
            r = await new F('Main', 'Meta', 'Clutter', 'Shell', 'GLib', 'foto', 'skene', `return (${js})`)(
                Main, Meta, Clutter, Shell, GLib, foto, skene);
        } catch (e) { r = `ERROR ${e.message}`; }
        llamada.return_value(new GLib.Variant('(s)', [JSON.stringify(r) ?? 'null']));
    }
}
