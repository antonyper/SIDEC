#!/usr/bin/env node
// aegis build [--json] [--root <dir>]     compile the project (aegis.config.ts) into its outputs
// aegis dev [--port <n>] [--root <dir>]   build, serve, rebuild on save and reload the page
// aegis check [--json] [--root <dir>] [--out <dir>] [--surface <file.json>]
//                                         verify the policies on the build (ADR-020); with
//                                         --surface, check a dynamic surface (untrusted JSON)
//
// Exit codes: 0 ok, 1 diagnostics with errors, 2 usage.
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { checkProject, checkSurface } from '@aegis/check';
import { validateStaticManifest } from '@aegis/protocol';
import { buildProject, formatText, writeBuild } from '@aegis/compiler';
import { startDev } from './dev.js';
const USAGE = 'usage: aegis build [--json] [--root <dir>] | aegis dev [--port <n>] [--root <dir>] | aegis check [--json] [--root <dir>] [--out <dir>] [--surface <file.json>]';
function parse(argv) {
    const [command, ...rest] = argv;
    let json = false;
    let root = process.cwd();
    let port = Number(process.env['PORT'] ?? 4321);
    let out;
    let surface;
    for (let i = 0; i < rest.length; i++) {
        const arg = rest[i];
        if (arg === '--json')
            json = true;
        else if (arg === '--root' && rest[i + 1])
            root = resolve(rest[++i]);
        else if (arg === '--port' && /^\d+$/.test(rest[i + 1] ?? ''))
            port = Number(rest[++i]);
        else if (arg === '--out' && rest[i + 1])
            out = rest[++i];
        else if (arg === '--surface' && rest[i + 1])
            surface = rest[++i];
        else
            return null;
    }
    return { command, json, root, port, ...(out ? { out } : {}), ...(surface ? { surface } : {}) };
}
const options = parse(process.argv.slice(2));
if (!options || !['build', 'dev', 'check'].includes(options.command ?? '')) {
    console.error(USAGE);
    process.exit(2);
}
if (options.command === 'build') {
    const result = await buildProject({ root: options.root });
    const errors = result.diagnostics.filter((d) => d.severity === 'error').length;
    if (result.ok)
        writeBuild(result);
    if (options.json) {
        const outputs = result.ok ? JSON.parse(result.files.get('.aegis/build.json')?.toString('utf8') ?? '{}').files : {};
        process.stdout.write(`${JSON.stringify({ ok: result.ok, errors, warnings: result.diagnostics.length - errors, diagnostics: result.diagnostics, outputs }, null, 2)}\n`);
    }
    else {
        if (result.diagnostics.length)
            process.stderr.write(`${formatText(result.diagnostics, options.root)}\n`);
        if (result.ok) {
            const views = [...result.files.keys()].filter((f) => f.startsWith('manifests/')).length;
            process.stdout.write(`aegis build: ${views} views, ${result.files.size} files → ${result.outDir}\n`);
        }
        else {
            process.stderr.write(`aegis build: failed with ${errors} error(s)\n`);
        }
    }
    process.exit(result.ok ? 0 : 1);
}
else if (options.command === 'check') {
    // The build's output directory: --out, or where aegis.config.json is (the project, or dist/).
    const out = options.out ? resolve(options.root, options.out) : [options.root, join(options.root, 'dist')].find((d) => existsSync(join(d, 'aegis.config.json')));
    if (!out || !existsSync(join(out, 'aegis.config.json'))) {
        console.error('aegis check: no build found (run aegis build first, or pass --out <dir>)');
        process.exit(2);
    }
    const project = checkProject({ dir: out });
    let surfaceDiagnostics = [];
    if (options.surface) {
        const config = JSON.parse(readFileSync(join(out, 'aegis.config.json'), 'utf8'));
        const contract = JSON.parse(readFileSync(join(out, '.aegis', 'events.json'), 'utf8')).views;
        const manifest = (id) => {
            const file = config.views[id]?.manifest;
            if (!file)
                return undefined;
            const resolved = JSON.parse(readFileSync(join(out, file), 'utf8').replace(/"asset:([^"]+?)(\.[a-z]+)"/g, '"/_aegis/a/$1.000000000000$2"'));
            const checked = validateStaticManifest(resolved);
            return checked.ok ? checked.value : undefined;
        };
        const surface = checkSurface(JSON.parse(readFileSync(resolve(options.root, options.surface), 'utf8')), {
            contract: Object.fromEntries(Object.entries(contract).map(([id, v]) => [id, { paths: v.paths ?? {}, events: v.events }])),
            manifest,
            ...(config.policies ? { policies: config.policies } : {}),
        });
        surfaceDiagnostics = surface.diagnostics;
    }
    const diagnostics = [...project.diagnostics, ...surfaceDiagnostics];
    const ok = !diagnostics.some((d) => d.severity === 'error');
    if (options.json) {
        process.stdout.write(`${JSON.stringify({ ok, diagnostics, policies: project.policies, pages: project.pages }, null, 2)}\n`);
    }
    else {
        if (diagnostics.length)
            process.stderr.write(`${formatText(diagnostics, out)}\n`);
        for (const p of project.policies)
            process.stdout.write(`  ${p.policy.padEnd(20)} ${p.verifiability.padEnd(12)} ${p.verdict.padEnd(26)} ${p.detail}\n`);
        process.stdout.write(`aegis check: ${ok ? 'ok' : 'failed'} — ${diagnostics.filter((d) => d.severity === 'error').length} error(s), ${diagnostics.filter((d) => d.severity === 'warning').length} warning(s)\n`);
    }
    process.exit(ok ? 0 : 1);
}
else {
    await startDev({ root: options.root, port: options.port });
}
//# sourceMappingURL=cli.js.map