import { readFile, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { cli, isMain, json, options } from '../common.mjs';
import { loadFlows } from './record-har.mjs';
import { methodPath, requestsFor } from './replay-plan.js';

function planFlow(har, id) {
  const metadata = har._run;
  const entries = har.log.entries;
  const requests = entries.map(entry => {
    const { request, response, _phase, _binding } = entry;
    const url = new URL(request.url);
    if (url.origin !== metadata.origin) throw new Error('Unexpected origin in HAR');
    return {
      method: request.method, path: url.pathname + url.search, headers: request.headers,
      body: request.postData, status: response.status, phase: _phase, binding: _binding,
    };
  });
  for (const { headers, status } of requests) {
    if (!Number.isInteger(status) || status < 0) throw new Error('Invalid response status');
    for (const header of headers) {
      if (/^(authorization|proxy-authorization|cookie|set-cookie|x-csrf-token|x-luxel-csrf|x-luxel-view-key)$/i.test(header.name) &&
          header.value !== '[redacted]') throw new Error('Unredacted request headers in HAR');
    }
  }
  if (!requests.some(request => request.phase === 'auth' && request.method === 'POST') ||
      !requests.some(request => request.phase === 'flow')) throw new Error('HAR lacks a login or measured requests');
  return { id, tag: metadata.tag, number: metadata.number, requests };
}

export function verify(hars, framework, plan = undefined) {
  const expected = new Set(hars.flatMap(har => har.log.entries.map(({ request }) =>
    request.method + ' ' + new URL(request.url).pathname)));
  const actual = new Set(requestsFor(plan, framework).map(methodPath));
  const missing = [...expected].filter(path => !actual.has(path)).sort();
  const extra = [...actual].filter(path => !expected.has(path)).sort();
  return { missing, extra, matched: !missing.length && !extra.length, expected: [...expected].sort(), replayed: [...actual].sort() };
}

export async function verifyHar(cfg, { compile = false } = {}) {
  const directory = resolve(cfg.out, 'load');
  const results = [];
  for (const framework of cfg.frameworks) {
    const planFile = resolve(directory, framework + '.replay.json');
    const hars = [];
    const unavailable = [];
    for (const id of loadFlows) {
      try {
        hars.push(JSON.parse(await readFile(resolve(directory, framework + '-' + id + '.har'), 'utf8')));
      } catch {
        unavailable.push(id);
      }
    }
    if (unavailable.length) {
      if (compile) await rm(planFile, { force: true });
      results.push({ framework, status: 'not run', unavailable });
      continue;
    }
    try {
      const plan = compile ? { framework, flows: hars.map((har, index) => planFlow(har, loadFlows[index])) } :
        JSON.parse(await readFile(planFile, 'utf8'));
      // Compare each sequence's method/path coverage as well as the framework's aggregate coverage.
      const byFlow = Object.fromEntries(hars.map((har, index) => {
        const id = loadFlows[index];
        return [id, verify([har], framework, { ...plan, flows: plan.flows.filter(flow => flow.id === id) })];
      }));
      const checks = verify(hars, framework, plan);
      const matched = Object.values(byFlow).every(result => result.matched) && checks.matched;
      if (matched && compile) await json(planFile, plan);
      results.push({ framework, status: matched ? 'ok' : 'failed', ...checks, byFlow });
    } catch {
      if (compile) await rm(planFile, { force: true });
      results.push({ framework, status: 'failed', reason: 'Missing or unsupported replay plan' });
    }
  }
  await json(resolve(directory, 'verify-har.json'), results);
  return results;
}

if (isMain(import.meta.url)) cli(async () => {
  const args = process.argv.slice(2);
  const compile = args[0] === '--compile';
  if (compile) args.shift();
  const results = await verifyHar(options(args), { compile });
  process.exitCode = results.every(row => row.status === 'ok') ? 0 : 1;
});
