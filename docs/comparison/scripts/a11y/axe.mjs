import { resolve } from 'node:path';
import { browser, cli, failure, frontend, isMain, json, options } from '../common.mjs';
import { context } from '../flows/ui.mjs';

function counts(results) {
  const byImpact = {};
  const byRule = {};
  for (const violation of results.violations) {
    const impact = violation.impact ?? 'unknown';
    byImpact[impact] = (byImpact[impact] ?? 0) + 1;
    byRule[violation.id] = { impact, violations: 1, nodes: violation.nodes.length };
  }
  return { violations: results.violations.length, byImpact, byRule };
}

// Keep the full axe result structure. Remove inline scripts and input values from reported markup.
function sanitize(results, secrets) {
  return JSON.parse(JSON.stringify(results, (key, value) => {
    if (/^(?:authorization|cookie|set-cookie|access_token|password|csrf)$/i.test(key)) return '[redacted]';
    if (typeof value !== 'string') return value;
    let safe = value.replace(/\bvalue\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, 'value="[redacted]"')
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '<script>[redacted]</script>');
    for (const secret of secrets) safe = safe.replaceAll(secret, '[redacted]');
    return safe;
  }));
}

export async function runAxe(cfg) {
  const { default: AxeBuilder } = await import('@axe-core/playwright');
  const chrome = await browser();
  const summary = [];
  try {
    for (const framework of cfg.frameworks) {
      const app = await frontend(framework);
      for (const id of cfg.flows.filter(id => cfg.role !== 'operator' || ['F1', 'F9'].includes(id))) {
        const session = await chrome.newContext({ acceptDownloads: true });
        const page = await session.newPage();
        page.setDefaultTimeout(10000);
        const screens = [];
        const ctx = context(framework, { role: cfg.role });
        const audited = new Set();
        try {
          if (!app.signsIn.has(id)) {
            await app.login(page, ctx);
            await app.prepare(page, ctx, id);
          }
          ctx.screen = async (current, label) => {
            const screenKey = new URL(current.url()).pathname + '\n' + label;
            if (audited.has(screenKey)) return;
            audited.add(screenKey);
            const raw = await new AxeBuilder({ page: current }).analyze();
            const file = [framework, id, screens.length + 1].join('-') + '.axe.json';
            const secrets = (await session.cookies()).map(cookie => cookie.value).filter(value => value.length >= 8);
            await json(resolve(cfg.out, 'a11y', file), sanitize(raw, secrets));
            screens.push({ label, file, ...counts(raw) });
          };
          await app.flows[id](page, ctx);
          summary.push({ framework, flow: id, role: cfg.role, screens, status: ctx.unverified?.length ? 'partial' : 'ok', unverified: ctx.unverified });
        } catch (error) {
          summary.push({ framework, flow: id, role: cfg.role, screens, ...failure(error, ctx.step) });
        } finally {
          await session.close();
        }
      }
    }
  } finally {
    await chrome.close();
    await json(resolve(cfg.out, 'a11y', 'axe-summary.json'), summary);
  }
  return summary.filter(row => row.status === 'failed').length;
}

if (isMain(import.meta.url)) cli(async () => { process.exitCode = (await runAxe(options())) ? 1 : 0; });
