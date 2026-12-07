// Functional run of the pack's flow drivers (no measurement). Usage: node flowrun.mjs <fw> <flow,...>
import { chromium } from 'playwright';
import { context } from './flows/ui.mjs';
const [fw, list] = process.argv.slice(2);
const app = await import(`./flows/${fw}.mjs`);
const b = await chromium.launch({ executablePath: '/root/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome' });
for (const id of list.split(',')) {
  const page = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  const ctx = context(fw);
  if (process.env.NETLOG) { page.on('request', r => r.method() !== 'GET' && console.log('REQ', r.method(), r.url(), (r.postData() ?? '').slice(0, 300))); page.on('response', async r => r.request().method() !== 'GET' && console.log('RES', r.status(), r.url(), (await r.text().catch(() => '')).slice(0, 300))); page.on('dialog', d => console.log('DIALOG', d.message())); page.on('console', m => m.type() === 'error' && console.log('CONSOLE', m.text().slice(0, 200))); }
  const t = Date.now();
  try {
    if (id !== 'B1') await app.login(page, ctx);
    await app.prepare?.(page, ctx, id);
    await app.flows[id](page, ctx);
    console.log(fw, id, 'OK', Date.now() - t, 'ms', ctx.unverified ? 'unverified=' + ctx.unverified.join('|') : '');
  } catch (e) {
    if (process.env.LABELS) for (const n of ['Cantidad *', 'Observación']) console.log('LABEL', n, await page.getByLabel(n, { exact: true }).count(), await page.getByLabel(new RegExp(n.replace('*','\\*'))).count());
    if (process.env.LABELS) console.log('LABEL /Cantidad/', await page.getByLabel(/Cantidad/).count(), JSON.stringify(await page.getByLabel(/Cantidad/).evaluateAll(es => es.map(e => [e.tagName, e.value]))));
    console.log('INVALID', JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('input,select,textarea')].filter(e => !e.checkValidity()).map(e => ({ name: e.name, aria: e.getAttribute('aria-label'), value: e.value, step: e.step, min: e.min, max: e.max, msg: e.validationMessage }))).catch(() => 'n/a')));
    console.log(fw, id, 'FAIL at step:', ctx.step, '::', (e.safeReason ?? e.message).split('\n')[0]);
    await page.screenshot({ path: `/tmp/claude-0/s/851067738858/scratchpad/fail-${fw}-${id}.png`, fullPage: true }).catch(() => {});
  }
  await page.context().close();
}
await b.close();
