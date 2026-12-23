// gjs -m pruebas/condicion.js [carpeta del taller]: de tus fondos solo mira si las
// condiciones se dejan leer; nunca las ejecuta.
import GLib from 'gi://GLib';
import System from 'system';
import {cumple, leer} from '../extension/condicion.js';

const v = new Map(Object.entries({a: true, b: false, modo: '3', n: 5}));
const casos = {
    '': true, 'a.value': true, 'b.value': false, '!b.value && a.value': true,
    'a.value && b.value || n.value > 4': true, 'modo.value == 3': true, 'modo.value === "3"': true,
    "modo.value != '3'": false, '(a.value || b.value) && !(n.value <= 4)': true,
    'b.value && (a.value || n.value)': false, 'a.value == true': true, 'noexiste.value': false,
    'n.value == -5': false, 'a.value &&': true, 'imports.gi.Gio': true,
    'a.value; b.value': true, '))': true,
};
let mal = 0;
for (const [texto, debe] of Object.entries(casos)) {
    if (cumple(texto, v) !== debe) {
        print(`MAL   «${texto}» no da ${debe}`);
        mal = 1;
    }
}
let leidas = 0;
const raras = new Set();
const lista = ARGV[0] ? GLib.Dir.open(ARGV[0], 0) : null;
for (let n; (n = lista?.read_name());) {
    let bytes;
    try {
        [, bytes] = GLib.file_get_contents(`${ARGV[0]}/${n}/project.json`);
    } catch {
        continue;
    }
    const p = JSON.parse(new TextDecoder().decode(bytes)).general?.properties ?? {};
    const valores = new Map(Object.entries(p).map(([k, x]) => [k, x.value]));
    for (const {condition} of Object.values(p)) {
        if (!condition)
            continue;
        try {
            leer(condition, valores);
            leidas++;
        } catch {
            raras.add(condition);
        }
    }
}
raras.forEach(c => print(`no sé leer: ${c}`));
print(mal ? 'Condiciones MAL' : `Condiciones OK (${leidas} de tus fondos)`);
System.exit(mal);
