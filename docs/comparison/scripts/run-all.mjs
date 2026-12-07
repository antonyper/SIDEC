import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { cli, here, isMain, json, options } from './common.mjs';
import { runAxe } from './a11y/axe.mjs';
import { runKeyboard } from './a11y/keyboard.mjs';
import { measurePages } from './code/asset-pages.mjs';
import { runLab } from './lab/run-lighthouse.mjs';
import { summarize } from './lab/summarize.mjs';
import { recordHar } from './load/record-har.mjs';
import { verifyHar } from './load/verify-har.mjs';
import { runSecurity } from './security/token.mjs';

function command(file, args, { env = process.env, quiet = false } = {}) {
  return new Promise(resolveDone => {
    const child = spawn(file, args, { cwd: here, env, stdio: quiet ? 'ignore' : 'inherit' });
    child.on('error', () => resolveDone(1));
    child.on('close', status => resolveDone(status ?? 1));
  });
}

export async function runLoad(cfg) {
  const directory = resolve(cfg.out, 'load');
  const recorded = await recordHar({ ...cfg, flows: ['F2', 'F5', 'F1'] });
  const verified = await verifyHar(cfg, { compile: true });
  const report = [];
  let previous = false;
  for (const row of verified) {
    const framework = row.framework;
    if (row.status !== 'ok') {
      report.push(row);
      console.log(framework + ' load ' + row.status);
      continue;
    }
    if (previous) {
      console.log('Resting for ten minutes before the next framework');
      await setTimeout(10 * 60 * 1000);
    }
    previous = true;
    console.log('Running the k6 load profile for ' + framework);
    const env = { ...process.env,
      SIDEC_K6_PLAN: resolve(directory, framework + '.replay.json'),
      SIDEC_K6_SUMMARY: resolve(directory, framework + '.k6.json'),
    };
    const code = await command('k6', ['run', '--quiet', '--log-output=none', '--no-usage-report',
      resolve(here, 'load', 'k6-' + framework + '.js')], { env, quiet: true });
    report.push({ framework, status: code ? 'failed' : 'ok', exitCode: code });
  }
  await json(resolve(directory, 'load-status.json'), report);
  return recorded.some(row => row.status === 'failed') || report.some(row => row.status === 'failed');
}

export async function runAll(mode, cfg) {
  const entries = {
    lab: [['lighthouse', () => runLab(cfg)], ['summary', async () => { await summarize(resolve(cfg.out, 'lab')); }]],
    load: [['load', () => runLoad(cfg)]],
    a11y: [['axe', () => runAxe(cfg)], ['keyboard', () => runKeyboard(cfg)]],
    security: [['security', () => runSecurity(cfg, { headers: true })]],
    code: [
      ['loc', () => command('bash', [resolve(here, 'code/loc.sh'), resolve(cfg.out, 'code')])],
      ['build-size', () => command('bash', [resolve(here, 'code/build-size.sh'), resolve(cfg.out, 'code')])],
      ['client-assets', () => measurePages(cfg)],
    ],
  };
  if (cfg.role === 'operator' && mode !== 'a11y') throw new Error('Operator checks are run through a11y');
  const jobs = mode === 'all' ? Object.values(entries).flat() : entries[mode];
  if (!jobs) throw new Error('Unknown measurement suite');
  await mkdir(cfg.out, { recursive: true });
  console.log('SIDEC output directory ' + cfg.out);
  const report = [];
  for (const [suite, run] of jobs) {
    try {
      report.push({ suite, status: (await run()) ? 'failed' : 'ok' });
    } catch {
      report.push({ suite, status: 'failed', reason: 'Missing prerequisite or unexpected suite error' });
    }
    console.log(suite + ' ' + report.at(-1).status);
    await json(resolve(cfg.out, 'status-' + mode + '.json'), report);
  }
  return report.some(row => row.status === 'failed') ? 1 : 0;
}

if (isMain(import.meta.url)) cli(async () => {
  const [mode, ...args] = process.argv.slice(2);
  process.exitCode = await runAll(mode, options(args));
});
