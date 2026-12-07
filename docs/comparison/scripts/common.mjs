import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { hostname } from 'node:os';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Browser API debugging can print form arguments. Keep it disabled in measurement processes.
delete process.env.DEBUG;
delete process.env.PWDEBUG;

export const frameworks = ['luxel', 'next', 'astro'];
// The ten heavy flows (owner, COORD 16:55Z): the parity set, the measurement set and the external review's flow list.
export const flowIds = Array.from({ length: 10 }, (_, i) => 'F' + (i + 1));
export const here = fileURLToPath(new URL('.', import.meta.url));
const defaults = {
  luxel: 'https://sidec.tyc-iasolutions.com',
  next: 'https://sidecnext.tyc-iasolutions.com',
  astro: 'https://sidecastro.tyc-iasolutions.com',
};

export function base(framework) {
  const url = new URL(process.env['SIDEC_URL_' + framework.toUpperCase()] || defaults[framework]);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash || url.pathname !== '/') {
    throw new Error('Use an HTTP(S) origin for the frontend');
  }
  return url.origin;
}

export function credentials() {
  const username = process.env.SIDEC_TESTER_USER;
  const password = process.env.SIDEC_TESTER_PASSWORD;
  if (!username || !password) throw new Error('Set SIDEC_TESTER_USER and SIDEC_TESTER_PASSWORD');
  return { username, password };
}

function filePart(value) {
  return String(value).replace(/[^a-zA-Z0-9_.-]/g, '-');
}

export function options(argv = process.argv.slice(2)) {
  const flags = Object.fromEntries(Array.from({ length: Math.floor(argv.length / 2) }, (_, i) => {
    const pair = argv.slice(i * 2, i * 2 + 2);
    if (!['--out', '--runner', '--runs', '--flows', '--frameworks', '--profiles', '--role'].includes(pair[0]) || !pair[1]) {
      throw new Error('Unknown or incomplete option');
    }
    return [pair[0], pair[1]];
  }));
  if (argv.length % 2) throw new Error('Missing option value');
  const runner = filePart(flags['--runner'] || process.env.SIDEC_RUNNER || hostname());
  const runs = Number(flags['--runs'] || 15);
  if (!Number.isSafeInteger(runs) || runs < 1) throw new Error('Runs must be a positive integer');
  const choose = (value, allowed) => {
    if (!value) return allowed;
    const selection = value.split(',');
    if (new Set(selection).size !== selection.length || selection.some(item => !allowed.includes(item))) throw new Error('Invalid selection');
    return allowed.filter(item => selection.includes(item));
  };
  const role = flags['--role'] ?? 'admin';
  if (!['admin', 'operator'].includes(role)) throw new Error('Invalid tester role');
  return {
    runner, runs, role,
    out: resolve(flags['--out'] || resolve(here, 'results', new Date().toISOString().replaceAll(':', '-') + '-' + runner)),
    flows: choose(flags['--flows'], flowIds),
    frameworks: choose(flags['--frameworks'], frameworks),
    profiles: choose(flags['--profiles'], ['mobile', 'desktop']),
  };
}

export function isMain(url) {
  return Boolean(process.argv[1]) && fileURLToPath(url) === resolve(process.argv[1]);
}

// Persist only allowlisted structures. This last pass also covers embedded credentials and JWTs.
export function redact(text) {
  let output = String(text);
  for (const name of ['SIDEC_TESTER_USER', 'SIDEC_TESTER_PASSWORD']) {
    const value = process.env[name];
    if (!value) continue;
    for (const variant of new Set([value, encodeURIComponent(value), JSON.stringify(value).slice(1, -1)])) {
      output = output.replaceAll(variant, '[redacted]');
    }
  }
  return output.replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, '[redacted]');
}

export function cleanUrl(value, origin) {
  try {
    const url = new URL(value, origin);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return '[omitted]';
    for (const key of url.searchParams.keys()) {
      if (!/^(?:q|estado|page|guia_id|next|_rsc|sort|_action|_astroAction)$/.test(key)) url.searchParams.delete(key);
    }
    url.hash = '';
    return redact(url.href);
  } catch {
    return '[omitted]';
  }
}

export async function json(file, data) {
  await mkdir(resolve(file, '..'), { recursive: true });
  // Redact string values before serialization to preserve valid JSON for all credential values.
  await writeFile(file, JSON.stringify(data, (_, value) => typeof value === 'string' ? redact(value) : value, 2) + '\n', { mode: 0o600 });
}

export function runId() {
  return randomUUID().slice(0, 12);
}

export function cli(main) {
  main().catch(() => {
    console.error('SIDEC command failed. Check prerequisites, configuration and the saved status reports.');
    process.exitCode = 1;
  });
}

export async function browser() {
  const { chromium } = await import('playwright');
  return chromium.launch();
}

export async function frontend(framework) {
  return import('./flows/' + framework + '.mjs');
}

export function pending(framework, flow) {
  return new Error(framework + ' ' + flow + ': pending the Luxel selected-flows build');
}

export function failure(error, step) {
  const message = error?.message || '';
  if (/^luxel S[1256]: pending the Luxel selected-flows build$/.test(message)) return { status: 'not run', reason: message };
  if (error?.name === 'MissingFixture') return { status: 'not run', reason: message };
  return { status: 'failed', step, reason: error?.name === 'TimeoutError' ? 'UI timed out' : error?.safeReason || 'Unexpected failure' };
}
