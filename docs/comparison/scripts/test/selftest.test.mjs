import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { flowIds, frameworks, json } from '../common.mjs';
import { overlaps, stats, summarize } from '../lab/summarize.mjs';
import { postData } from '../load/record-har.mjs';
import { pathFor } from '../load/replay-plan.js';
import { verify } from '../load/verify-har.mjs';

test('all Node entry points load without installing browser dependencies', async () => {
  const modules = [
    '../common.mjs', '../run-all.mjs', '../flows/ui.mjs', '../flows/rest-ui.mjs',
    '../lab/run-lighthouse.mjs', '../lab/summarize.mjs',
    '../load/record-har.mjs', '../load/verify-har.mjs', '../load/replay-plan.js',
    '../a11y/axe.mjs', '../a11y/keyboard.mjs', '../security/token.mjs', '../code/asset-pages.mjs',
  ];
  await Promise.all(modules.map(path => import(path)));
  for (const framework of frameworks) {
    const module = await import('../flows/' + framework + '.mjs');
    assert.equal(typeof module.login, 'function');
    assert.deepEqual(Object.keys(module.flows), flowIds);
    for (const flow of Object.values(module.flows)) assert.equal(typeof flow, 'function');
  }
});

test('the ten heavy flows are the same functions on all three frontends', async () => {
  const [luxel, next, astro] = await Promise.all(['luxel', 'next', 'astro'].map(name => import('../flows/' + name + '.mjs')));
  assert.deepEqual(flowIds, ['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10']);
  for (const id of flowIds) assert.ok(luxel.flows[id] === next.flows[id] && next.flows[id] === astro.flows[id]);
  await assert.rejects(luxel.flows.F7(null, {}), { name: 'MissingFixture' });
});

test('summary uses unrounded linear quartiles and preserves failed attempts', async () => {
  const dir = await mkdtemp(resolve(tmpdir(), 'sidec-summary-'));
  try {
    const fixture = { luxel: [1001, 1003, 1005, 1007], next: [1004, 1006, 1008, 1010], astro: [2000, 2002, 2004, 2006] };
    for (const [framework, values] of Object.entries(fixture)) {
      for (const [run, value] of values.entries()) {
        await json(resolve(dir, framework + '-' + run + '.metrics.json'), {
          framework, run: run + 1, flow: 'S1', profile: 'desktop', cache: 'cold',
          status: 'ok', metrics: { LCP: value }, raw: framework + '-' + run + '.flow.json',
        });
      }
    }
    await json(resolve(dir, 'luxel-failed.metrics.json'), {
      framework: 'luxel', run: 5, flow: 'S1', profile: 'desktop', cache: 'cold',
      status: 'failed', metrics: { LCP: 300 },
    });
    const [claim] = await summarize(dir);
    assert.deepEqual(claim.byFramework.luxel, { n: 4, median: 1004, p25: 1002.5, p75: 1005.5, min: 1001, max: 1007 });
    assert.deepEqual(stats([9, 4, 5]), { n: 3, median: 5, p25: 4.5, p75: 7, min: 4, max: 9 });
    assert.equal(stats([null, NaN]), null);
    assert.ok(overlaps({ p25: 1, p75: 2 }, { p25: 2, p75: 3 }));
    assert.match(claim.claim, /^Tie\b/);
    assert.equal(claim.comparisons['luxel/astro'].ratio, '2.0');
    const output = JSON.parse(await readFile(resolve(dir, 'summary.json'), 'utf8'));
    assert.equal(output.samples.filter(sample => sample.status === 'failed').length, 1);
    assert.match(await readFile(resolve(dir, 'RESULTS.md'), 'utf8'), /1004 \[1002\.5, 1005\.5\]/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('HAR templates omit login fields and reject unknown body fields', () => {
  // Empty synthetic form fields exercise parameter names without test credentials.
  const credentials = {};
  const request = {
    headers: () => ({ 'content-type': 'application/x-www-form-urlencoded' }),
    postData: () => 'username=&password=&next=%2F',
  };
  assert.deepEqual(postData(request, true, credentials).params, [
    { name: 'username', value: '${SIDEC_TESTER_USER}' },
    { name: 'password', value: '${SIDEC_TESTER_PASSWORD}' },
    { name: 'next', value: '/' },
  ]);
  assert.throws(() => postData({ ...request, postData: () => 'authorization=' }, false, credentials));
});

test('verifier reports path drift and replay binds only known object IDs', () => {
  const har = { log: { entries: [
    { request: { method: 'GET', url: 'https://example.invalid/guias/91?_rsc=a' } },
    { request: { method: 'POST', url: 'https://example.invalid/guias' } },
  ] } };
  const plan = { framework: 'next', flows: [{ requests: [{ method: 'GET', path: '/guias/91?_rsc=b' }] }] };
  const mismatch = verify([har], 'next', plan);
  assert.deepEqual(mismatch.missing, ['POST /guias']);
  assert.equal(mismatch.matched, false);
  plan.flows[0].requests.push({ method: 'POST', path: '/guias' });
  assert.equal(verify([har], 'next', plan).matched, true);
  const ids = { guide: { 91: '994' }, liquidation: { 27: '234' }, collection: {}, lines: {} };
  assert.equal(pathFor('/api/liquidaciones/guia/91?guia_id=91', ids), '/api/liquidaciones/guia/994?guia_id=994');
  assert.equal(pathFor('/api/cobranzas/liquidacion/27', ids), '/api/cobranzas/liquidacion/234');
  assert.equal(pathFor('/api/inventario/91/movimientos', ids), '/api/inventario/91/movimientos');
});
