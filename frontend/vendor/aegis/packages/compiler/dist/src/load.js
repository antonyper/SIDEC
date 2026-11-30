// Loads the TypeScript a project is written in (views, aegis.config.ts, the server contract):
// bundles one entry with esbuild and imports the result in this Node process. Build time only:
// this code runs with the build's privileges, like any build script (ADR-010).
//
// Views are compiled with the development JSX runtime of @aegis/ui, so every element carries
// file:line:column. Imports of React (or of hooks) are stopped here with a located diagnostic.
import { readFileSync } from 'node:fs';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { build } from 'esbuild';
import { diagnostic } from './diagnostics.js';
/** Packages a view can never use: they exist to run components in the browser. */
const REACT_FAMILY = /^(react|react-dom|preact|solid-js|vue|svelte|next|@mui|@emotion|styled-components|@tanstack\/react-[a-z-]+)(\/.*)?$/;
const HOOK = /\buse[A-Z][A-Za-z0-9]*\b/;
export const toPosix = (path) => path.split(sep).join('/');
function locate(root, message) {
    const loc = message.location;
    if (!loc)
        return { file: 'aegis.config.ts', line: 1, column: 1 };
    const file = isAbsolute(loc.file) ? toPosix(relative(root, loc.file)) : toPosix(loc.file);
    // esbuild columns are 0-based; diagnostics are 1-based everywhere.
    return { file, line: loc.line, column: loc.column + 1 };
}
/** The statement text of an import that starts before `line` (multi-line imports included). */
function importStatement(root, at) {
    try {
        const lines = readFileSync(resolve(root, at.file), 'utf8').split('\n');
        let start = at.line - 1;
        while (start > 0 && !/^\s*import\b/.test(lines[start] ?? ''))
            start -= 1;
        return lines.slice(start, at.line).join('\n');
    }
    catch {
        return '';
    }
}
function toDiagnostic(root, message) {
    const at = locate(root, message);
    const text = message.text;
    const blocked = /^aegis:blocked-import (.+)$/.exec(text);
    if (blocked) {
        const specifier = blocked[1];
        const statement = importStatement(root, at);
        const hook = HOOK.exec(statement)?.[0];
        if (hook) {
            return diagnostic('AEGIS-E003', at, `"${hook}" is a React hook. Aegis views run once, at build time, and nothing of them runs in the browser: there is no client state or effect to hook into.`, 'Show server state with <Text bind="..."> and change it with <Action event="..."> handled by defineEvent on the server; for local presentation use onSuccess (clear, focus).');
        }
        return diagnostic('AEGIS-E002', at, `Import of "${specifier}". React (and any client component library) does not exist in an Aegis page: the browser receives a compiled template and the universal runtime, never app code.`, 'Import components from "@aegis/ui" (View, Stack, Row, Text, Field, Action, Collection, Status). Your own helper components and data files are fine.');
    }
    const missingExport = /No matching export in "[^"]*" for import "([^"]+)"/.exec(text);
    if (missingExport && HOOK.test(missingExport[1])) {
        return diagnostic('AEGIS-E003', at, `"${missingExport[1]}" is a hook, and @aegis/ui has no hooks: a view has no client state or effects.`, 'Bind server state with <Text bind="...">, send changes with <Action event="..."> (defineEvent on the server), and declare local transitions in onSuccess.');
    }
    if (missingExport || /Could not resolve/.test(text)) {
        return diagnostic('AEGIS-E020', at, text, missingExport ? `@aegis/ui exports View, Stack, Row, Text, Field, Action, Collection and Status. Check the name of "${missingExport[1]}".` : 'Check the path, or install the package. Views may import @aegis/ui, your own files and static data.');
    }
    return diagnostic('AEGIS-E000', at, text, 'Fix the TypeScript/JSX syntax at this position.');
}
const guard = {
    name: 'aegis-import-guard',
    setup(b) {
        b.onResolve({ filter: REACT_FAMILY }, (args) => ({ errors: [{ text: `aegis:blocked-import ${args.path}` }] }));
    },
};
/**
 * Bundles `entry` (absolute) and imports it. `jsx` compiles TSX with @aegis/ui's dev runtime.
 * Determinism: no timestamps, no absolute paths in the bundle (absWorkingDir = project root).
 */
export async function loadModule(root, entry, options) {
    let code;
    let inputs;
    try {
        const result = await build({
            entryPoints: [entry],
            absWorkingDir: root,
            bundle: true,
            write: false,
            metafile: true,
            format: 'esm',
            platform: 'node',
            target: 'node22',
            logLevel: 'silent',
            legalComments: 'none',
            charset: 'utf8',
            sourcemap: false,
            ...(options.jsx ? { jsx: 'automatic', jsxDev: true, jsxImportSource: '@aegis/ui' } : {}),
            // Keep every import, also unused ones (an unused `import React` is still an error).
            tsconfigRaw: { compilerOptions: { verbatimModuleSyntax: true, ...(options.jsx ? { jsx: 'react-jsxdev', jsxImportSource: '@aegis/ui' } : {}) } },
            plugins: options.jsx ? [guard] : [],
        });
        code = result.outputFiles[0]?.text ?? '';
        inputs = Object.keys(result.metafile.inputs)
            .filter((f) => !f.includes('node_modules'))
            .map((f) => toPosix(f))
            .sort();
    }
    catch (failure) {
        const errors = failure.errors;
        if (!errors)
            throw failure;
        return { ok: false, diagnostics: errors.map((m) => toDiagnostic(root, m)) };
    }
    // A data: URL module: nothing is written to disk, and the same bytes give the same module.
    const module = (await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`));
    return { ok: true, module, inputs };
}
//# sourceMappingURL=load.js.map