import { readdir, readFile, writeFile } from 'node:fs/promises';
import { relative, resolve } from 'node:path';
import { cli, frameworks, here, isMain, json, options, redact } from '../common.mjs';

export function quantile(ordered, fraction) {
  if (!ordered.length) return null;
  const index = (ordered.length - 1) * fraction;
  const lower = Math.floor(index);
  const upper = Math.ceil(index);
  return ordered[lower] + (ordered[upper] - ordered[lower]) * (index - lower);
}

export function stats(values) {
  const ordered = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!ordered.length) return null;
  return { n: ordered.length, median: quantile(ordered, 0.5), p25: quantile(ordered, 0.25),
    p75: quantile(ordered, 0.75), min: ordered[0], max: ordered.at(-1) };
}

export function overlaps(first, second) {
  return first.p25 <= second.p75 && second.p25 <= first.p75;
}

function outcome(byFramework) {
  if (frameworks.some(fw => !byFramework[fw])) return { claim: 'Incomplete', comparisons: {} };
  const ordered = frameworks.toSorted((a, b) => byFramework[a].median - byFramework[b].median);
  const comparisons = {};
  for (const [index, a] of ordered.entries()) {
    for (const b of ordered.slice(index + 1)) {
      const first = byFramework[a], second = byFramework[b];
      comparisons[a + '/' + b] = { outcome: overlaps(first, second) ? 'tie' : a,
        ratio: first.median > 0 ? (second.median / first.median).toPrecision(2) : null };
    }
  }
  const [best] = ordered;
  const tied = ordered.filter(fw => overlaps(byFramework[best], byFramework[fw]));
  return { claim: tied.length > 1 ? 'Tie (' + tied.join(', ') + ')' : best, comparisons };
}

export function summarizeRecords(records) {
  const groups = Map.groupBy(records, row => [row.flow, row.profile, row.cache].join(' '));
  return [...groups].flatMap(([group, rows]) => {
    const metricNames = new Set(rows.flatMap(row => Object.keys(row.metrics ?? {})));
    return [...metricNames].map(metric => {
      const byFramework = Object.fromEntries(frameworks.map(fw => [fw,
        stats(rows.filter(row => row.framework === fw && row.status === 'ok').map(row => row.metrics[metric])),
      ]));
      return { id: group.replaceAll(' ', '-') + '-' + metric, metric, byFramework, ...outcome(byFramework), rows };
    });
  });
}

const label = value => String(value ?? 'unspecified').replaceAll('|', '\\|').replace(/[\r\n]/g, ' ');
const show = value => value ? value.median + ' [' + value.p25 + ', ' + value.p75 + ']' : '—';
const unique = (rows, f) => [...new Set(rows.map(f).filter(Boolean))].join(', ') || 'unspecified';

function claimsMarkdown(claims, directory) {
  const header = [
    '# SIDEC lab results', '',
    '**Measured by us, external validation pending.** These are synthetic lab results.', '',
    '| Claim id | Metric | Luxel | Next.js | Astro | Winner / tie | Conditions (date UTC, runner region, CF POP, profile, cold/warm, runs, limits, commits) | Script | Raw data |',
    '|---|---|---|---|---|---|---|---|---|',
  ];
  const lines = claims.map(claim => {
    const rows = claim.rows;
    const conditions = [
      unique(rows, row => row.timeUTC?.slice(0, 10)), unique(rows, row => row.runner),
      unique(rows, row => row.region), unique(rows, row => row.network),
      unique(rows.flatMap(row => [...row.navigationRequests ?? [], ...row.interactionRequests ?? []]), req => req.pop),
      rows[0].profile, rows[0].cache, unique(rows, row => row.browser), unique(rows, row => row.throttling),
      unique(rows, row => row.limits), ...frameworks.map(fw => {
        const attempts = rows.filter(row => row.framework === fw);
        const n = claim.byFramework[fw]?.n ?? 0;
        return [fw, n + '/' + attempts.length, unique(attempts, row => row.commit), unique(attempts, row => row.image)].join(' ');
      }),
    ].map(label).join('; ');
    const ratios = Object.entries(claim.comparisons).filter(([, value]) => value.ratio)
      .map(([pair, value]) => pair.split('/').reverse().join('/') + ' ' + value.ratio + '×').join(', ');
    const script = relative(directory, resolve(here, 'lab/run-lighthouse.mjs'));
    const raw = rows.filter(row => row.raw).map(row => '[' + row.framework + ' ' + row.run + '](' + row.raw + ')').join(', ');
    return '| ' + [claim.id, claim.metric, ...frameworks.map(fw => show(claim.byFramework[fw])), claim.claim + (ratios ? ' (' + ratios + ')' : ''),
      conditions, '[Lighthouse](' + script + ')', raw || '—'].join(' | ') + ' |';
  });
  if (!lines.length) lines.push('| (no metrics) | | | | | Incomplete | See summary.json | | |');
  return [...header, ...lines, ''].join('\n');
}

export async function summarize(directory) {
  const names = (await readdir(directory)).filter(name => name.endsWith('.metrics.json')).sort();
  const records = await Promise.all(names.map(async name => JSON.parse(await readFile(resolve(directory, name), 'utf8'))));
  const claims = summarizeRecords(records);
  const samples = records.map(({ navigationRequests, interactionRequests, ...record }, index) => ({ ...record, file: names[index] }));
  await json(resolve(directory, 'summary.json'), {
    status: 'measured by us, external validation pending',
    quartiles: 'linear interpolation at (n-1)p',
    claims: claims.map(({ rows, ...claim }) => ({ ...claim, files: rows.map(row => names[records.indexOf(row)]) })),
    samples,
  });
  await writeFile(resolve(directory, 'RESULTS.md'), redact(claimsMarkdown(claims, directory)), { mode: 0o600 });
  return claims;
}

if (isMain(import.meta.url)) cli(() => summarize(resolve(options().out, 'lab')));
