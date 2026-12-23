// La condición la escribió un desconocido: se comparan sus valores, nunca se ejecuta.
const PIEZA = /\s*(?:([A-Za-z_]\w*)(?:\.value)?|(-?\d+(?:\.\d+)?)|"([^"]*)"|'([^']*)'|(===|!==|==|!=|<=|>=|&&|\|\||[<>!()]))/y;

const COMPARA = {
    '==': (a, b) => a == b, '===': (a, b) => a == b,
    '!=': (a, b) => a != b, '!==': (a, b) => a != b,
    '<': (a, b) => a < b, '>': (a, b) => a > b,
    '<=': (a, b) => a <= b, '>=': (a, b) => a >= b,
};

function partir(texto) {
    const piezas = [];
    PIEZA.lastIndex = 0;
    while (PIEZA.lastIndex < texto.length) {
        const m = PIEZA.exec(texto);
        if (!m)
            throw new Error('no se entiende');
        const [, nombre, numero, comillas, simples, signo] = m;
        if (signo)
            piezas.push({signo});
        else if (nombre)
            piezas.push({nombre});
        else
            piezas.push({valor: numero === undefined ? comillas ?? simples : Number(numero)});
    }
    return piezas;
}

export function leer(texto, valores) {
    const piezas = partir(texto.trim());
    let i = 0;
    const es = signo => piezas[i]?.signo === signo && !!++i;
    const uno = () => {
        if (es('!'))
            return !uno();
        if (es('(')) {
            const dentro = alguno();
            if (!es(')'))
                throw new Error('falta cerrar');
            return dentro;
        }
        const p = piezas[i++];
        if (!p || p.signo)
            throw new Error('falta un valor');
        if ('valor' in p)
            return p.valor;
        if (p.nombre === 'true' || p.nombre === 'false')
            return p.nombre === 'true';
        return valores.get(p.nombre);
    };
    const comparado = () => {
        const a = uno();
        const f = COMPARA[piezas[i]?.signo];
        if (!f)
            return a;
        i++;
        return f(a, uno());
    };
    const cadena = (signo, parte, juntar) => () => {
        let r = parte();
        while (es(signo))
            r = juntar(r, parte());
        return r;
    };
    const todos = cadena('&&', comparado, (a, b) => a && b);
    const alguno = cadena('||', todos, (a, b) => a || b);
    const r = alguno();
    if (i < piezas.length)
        throw new Error('sobra algo');
    return !!r;
}

export function cumple(texto, valores) {
    try {
        return !texto || leer(texto, valores);
    } catch {
        return true;
    }
}
