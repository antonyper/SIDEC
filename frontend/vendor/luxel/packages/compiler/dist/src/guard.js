// Sprint 10 (H-ERRORS): what a React habit does inside a view at build time. A view runs once, in
// Node, while it is compiled: a fetch there would call the network during the build, a browser API
// does not exist, and process.env would be written into a PUBLIC template. While a view (and its
// helper components) is evaluated, these globals throw a ViewMisuse instead, which becomes a
// located diagnostic (E052, E053, E054) and the build stops before anything ran.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { diagnostic } from './diagnostics.js';
export class ViewMisuse extends Error {
    code;
    api;
    constructor(code, api) {
        super(`${api} used in a view at build time`);
        this.code = code;
        this.api = api;
    }
}
const DATA = ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource'];
const BROWSER = ['window', 'document', 'localStorage', 'sessionStorage', 'navigator', 'location', 'history', 'indexedDB', 'alert']; // luxel-lint: build-time-trap
/** Installs the traps; returns the function that restores every global as it was. */
export function guardBuildTime() {
    const saved = [];
    const trap = (name, code) => {
        saved.push([name, Object.getOwnPropertyDescriptor(globalThis, name)]);
        Object.defineProperty(globalThis, name, {
            configurable: true,
            get() {
                throw new ViewMisuse(code, name);
            },
        });
    };
    for (const name of DATA)
        trap(name, 'LUXEL-E052');
    for (const name of BROWSER)
        trap(name, 'LUXEL-E053');
    // Time and randomness (LUXEL-E026): caught when called, not only when two runs happen to differ
    // (two runs within one millisecond gave the same new Date().toISOString()).
    const RealDate = Date;
    const random = Math.random;
    class GuardedDate extends RealDate {
        constructor(...args) {
            if (args.length === 0)
                throw new ViewMisuse('LUXEL-E026', 'new Date()');
            super(...args);
        }
        static now() {
            throw new ViewMisuse('LUXEL-E026', 'Date.now()');
        }
    }
    globalThis.Date = GuardedDate;
    Math.random = () => {
        throw new ViewMisuse('LUXEL-E026', 'Math.random()');
    };
    const env = process.env;
    process.env = new Proxy({}, {
        get(_target, key) {
            throw new ViewMisuse('LUXEL-E054', `process.env.${String(key)}`);
        },
        has(_target, key) {
            throw new ViewMisuse('LUXEL-E054', `process.env.${String(key)}`);
        },
        ownKeys() {
            throw new ViewMisuse('LUXEL-E054', 'process.env');
        },
    });
    return () => {
        globalThis.Date = RealDate;
        Math.random = random;
        process.env = env;
        for (const [name, descriptor] of saved.reverse()) {
            if (descriptor)
                Object.defineProperty(globalThis, name, descriptor);
            else
                delete globalThis[name];
        }
    };
}
const PATTERN = {
    'LUXEL-E026': (api) => (api === 'new Date()' ? /\bnew\s+Date\s*\(\s*\)/ : api === 'Date.now()' ? /\bDate\.now\b/ : /\bMath\.random\b/),
    'LUXEL-E052': (api) => (api === 'fetch' ? /\bfetch\s*\(/ : new RegExp(`\\b${api}\\b`)),
    'LUXEL-E053': (api) => new RegExp(`\\b${api}\\b`),
    'LUXEL-E054': () => /\bprocess\.env\b/,
};
/** Where the misuse is written: the first code line (not a comment) of the view, then its helpers. */
function locate(root, files, pattern, fallback) {
    for (const file of files) {
        const path = join(root, file);
        if (!existsSync(path))
            continue;
        const lines = readFileSync(path, 'utf8').split('\n');
        for (const [index, line] of lines.entries()) {
            if (/^\s*(\/\/|\*|\/\*)/.test(line))
                continue;
            const match = pattern.exec(line);
            if (match)
                return { file, line: index + 1, column: match.index + 1 };
        }
    }
    return fallback;
}
export function misuseDiagnostic(error, root, viewFile, inputs, fallback) {
    const files = [viewFile, ...inputs.filter((f) => f !== viewFile && f.startsWith('src/'))];
    const at = locate(root, files, PATTERN[error.code](error.api), fallback);
    if (error.code === 'LUXEL-E026') {
        return diagnostic('LUXEL-E026', at, `"${error.api}" in a view. A view is compiled once into a public template that must be the same bytes on every build; time and randomness make it differ.`, 'Remove it from the view. A date or time the page shows is the server\'s: send it as a date() field from defineLoad. An id is the server\'s too.');
    }
    if (error.code === 'LUXEL-E052') {
        return diagnostic('LUXEL-E052', at, `"${error.api}" in a view. A view runs once, at build time, in Node: there is no request, no user and no browser then, so data cannot be fetched there. Data is server state.`, 'Declare the data in server/contract.ts, read it in defineLoad (server/events.ts) and show it with bind="…". Anything that changes after the page loads is an <Action event> handled by defineEvent.');
    }
    if (error.code === 'LUXEL-E053') {
        return diagnostic('LUXEL-E053', at, `"${error.api}" in a view. The view runs once, at build time, in Node, and none of its code reaches the browser, so browser APIs do not exist for it.`, 'What the page shows comes from the server (defineLoad); preferences and per-user data live on the server, never in browser storage; navigation is ctx.navigate() in a handler; presentation (hover, theme, layout) belongs in your stylesheet.');
    }
    return diagnostic('LUXEL-E054', at, `"${error.api}" in a view. Its value would be written into a PUBLIC compiled template at build time, for anyone to read.`, 'Read configuration and secrets on the server, in handlers or bindings, from the environment; a view only shows server state (bind="…").');
}
//# sourceMappingURL=guard.js.map