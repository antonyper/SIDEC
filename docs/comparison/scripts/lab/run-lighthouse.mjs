import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { cli, cleanUrl, failure, frontend, isMain, json, options } from '../common.mjs';
import { context, entries, routes } from '../flows/ui.mjs';

const metricsOf = lhr => {
  const audits = lhr?.audits ?? {};
  const numeric = id => Number.isFinite(audits[id]?.numericValue) ? audits[id].numericValue : null;
  const ms = id => numeric(id) === null ? null : Math.trunc(numeric(id));
  const items = audits['network-requests']?.details?.items;
  const js = items?.filter(item => item.resourceType === 'Script' || /(?:java|ecma)script/i.test(item.mimeType ?? ''));
  const sum = (records, key) => records?.every(item => Number.isFinite(item[key]))
    ? records.reduce((total, item) => total + item[key], 0) : null;
  return {
    TTFB: ms('server-response-time'), FCP: ms('first-contentful-paint'), LCP: ms('largest-contentful-paint'),
    CLS: numeric('cumulative-layout-shift'), INP: ms('interaction-to-next-paint') ?? ms('experimental-interaction-to-next-paint'),
    jsTransfer: sum(js, 'transferSize'), jsDecoded: sum(js, 'resourceSize'),
    transfer: sum(items, 'transferSize'), requests: items?.length ?? null,
  };
};

function commit(framework) {
  if (framework === 'next') return '9a4dfc1';
  if (process.env['SIDEC_COMMIT_' + framework.toUpperCase()]) return process.env['SIDEC_COMMIT_' + framework.toUpperCase()];
  try {
    const ref = framework === 'astro' ? 'feat/astro-comparison' : 'HEAD';
    return execFileSync('git', ['rev-parse', ref], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return 'unspecified';
  }
}

function redactReport(value, secrets) {
  if (typeof value === 'string') {
    let result = /^data:image\//.test(value) ? '[image omitted]' : value;
    for (const secret of secrets) result = result.replaceAll(secret, '[redacted]');
    return result;
  }
  if (Array.isArray(value)) return value.map(item => redactReport(item, secrets));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, child]) => {
      if (/^(?:authorization|proxy-authorization|cookie|cookies|set-cookie|x-(?:luxel-csrf|csrf-token)|password|access_token|postData|headers|requestHeaders|responseHeaders)$/i.test(key)) {
        return [key, '[redacted]'];
      }
      if (/^(?:authorization|proxy-authorization|cookie|set-cookie|x-(?:luxel-csrf|csrf-token))$/i.test(value.name ?? '')) {
        if (key === 'value') return [key, '[redacted]'];
      }
      return [key, redactReport(child, secrets)];
    }));
  }
  return value;
}

function networkCapture(client) {
  const records = [];
  const current = new Map();
  const update = (requestId, response) => {
    const record = current.get(requestId);
    if (!record) return;
    const headers = Object.fromEntries(Object.entries(response.headers ?? {}).map(([name, value]) => [name.toLowerCase(), value]));
    Object.assign(record, {
      status: response.status,
      pop: /-([a-z]{3})$/i.exec(headers['cf-ray'] ?? '')?.[1] ?? null,
      cacheStatus: /^[A-Z_-]+$/.test(headers['cf-cache-status'] ?? '') ? headers['cf-cache-status'] : null,
    });
  };
  client.on('Network.responseReceived', event => update(event.requestId, event.response));
  client.on('Network.loadingFailed', event => {
    const record = current.get(event.requestId);
    if (record) record.failed = true;
  });
  client.on('Network.requestWillBeSent', event => {
    if (event.redirectResponse) update(event.requestId, event.redirectResponse);
    if (!/^https?:/.test(event.request.url)) return;
    const record = {
      method: event.request.method, url: cleanUrl(event.request.url), status: null,
      pop: null, cacheStatus: null,
    };
    records.push(record);
    current.set(event.requestId, record);
  });
  return records;
}

export function startPath(framework, id, ctx) {
  if (id === 'S2' || id === 'S6') return ctx.guide?.path;
  return routes[framework][entries[id]];
}

const unavailable = (framework, id) => framework === 'luxel' && ['S1', 'S2', 'S3', 'S5', 'S6'].includes(id);

async function sample(deps, cfg, framework, id, profile, run, record) {
  const { puppeteer, chromium, startFlow, desktopConfig } = deps;
  const app = await frontend(framework);
  let chrome;
  const contexts = { cold: context(framework), warm: context(framework) };
  let setupError;
  let browserVersion = null;
  let page, pp, client, requests;
  try {
    if (!unavailable(framework, id)) {
      chrome = await puppeteer.launch({ executablePath: chromium.executablePath(), headless: true });
      browserVersion = await chrome.version();
      const initial = (await chrome.pages())[0]?.target();
      const playwright = await chromium.connectOverCDP(chrome.wsEndpoint());
      const mobile = profile === 'mobile';
      const session = await playwright.newContext({
        acceptDownloads: true,
        viewport: mobile ? { width: 412, height: 823 } : { width: 1350, height: 940 },
        isMobile: mobile, hasTouch: mobile, deviceScaleFactor: mobile ? 1.75 : 1,
      });
      [pp, page] = await Promise.all([
        chrome.waitForTarget(target => target.type() === 'page' && target !== initial, { timeout: 10000 }).then(target => target.page()),
        session.newPage(),
      ]);
      page.setDefaultTimeout(10000);
      client = await pp.createCDPSession();
      await client.send('Network.enable');
      requests = networkCapture(client);
      if (id !== 'B1') await app.login(page, contexts.cold);
      for (const ctx of Object.values(contexts)) await app.prepare(page, ctx, id);
    }
  } catch (error) {
    setupError = error;
  }

  try {
    for (const [cache, ctx] of Object.entries(contexts)) {
      const stem = [framework, id, profile, cache, String(run).padStart(2, '0')].join('-');
      const root = resolve(cfg.out, 'lab', stem);
      const conditions = {
        framework, flow: id, profile, cache, run, runId: ctx.runId, timeUTC: new Date().toISOString(), runner: cfg.runner,
        region: process.env.SIDEC_RUNNER_REGION ?? 'unspecified', network: process.env.SIDEC_RUNNER_NETWORK ?? 'unspecified',
        browser: browserVersion, url: ctx.origin, commit: commit(framework), image: process.env['SIDEC_IMAGE_' + framework.toUpperCase()] ?? 'unspecified',
        limits: process.env.SIDEC_LIMITS ?? '50m/500m CPU, 128Mi/512Mi RAM, one replica (public method)',
        throttling: profile === 'mobile' ? 'Lighthouse mobile simulated, 150 ms RTT, 1.6 Mbps, 4x CPU' : 'Lighthouse desktop preset',
      };
      let result;
      let flow;
      let navigationRequests = [];
      let interactionRequests = [];
      try {
        if (setupError) throw setupError;
        if (unavailable(framework, id)) await app.flows[id](null, ctx);
        if (cache === 'cold') {
          await page.goto('about:blank');
          await client.send('Network.clearBrowserCache');
        }
        if (id === 'B1' && cache === 'warm') {
          await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
          await page.context().clearCookies();
        }
        const flowOptions = { name: framework + ' ' + id, flags: { disableStorageReset: true, logLevel: 'silent' } };
        if (profile === 'desktop') flowOptions.config = desktopConfig;
        flow = await startFlow(pp, flowOptions);
        ctx.entry = entries[id];
        ctx.measureLogin = id === 'B1';
        ctx.measure = async (interaction, after) => {
          const begin = requests.length;
          await flow.startTimespan({ stepName: interaction.name });
          try {
            await interaction.click();
            await after?.();
          } finally {
            await flow.endTimespan();
            interactionRequests = requests.slice(begin);
          }
        };
        const begin = requests.length;
        await flow.navigate(new URL(startPath(framework, id, ctx), ctx.origin).href, { stepName: 'Entry navigation' });
        navigationRequests = requests.slice(begin);
        await app.flows[id](page, ctx);
        result = { status: ctx.unverified?.length ? 'partial' : 'ok', unverified: ctx.unverified, pdfs: ctx.pdfs, dashboard: ctx.dashboard };
      } catch (error) {
        result = failure(error, ctx.step ?? 'Browser or fixture setup');
      }

      let navigation = {};
      let interaction = {};
      let raw;
      if (flow) {
        try {
          const report = await flow.createFlowResult();
          const secrets = (await page.context().cookies()).map(cookie => cookie.value).filter(value => value.length >= 8);
          await json(root + '.flow.json', redactReport(report, secrets));
          raw = stem + '.flow.json';
          navigation = metricsOf(report.steps.find(step => step.lhr?.gatherMode === 'navigation')?.lhr);
          interaction = metricsOf(report.steps.find(step => step.lhr?.gatherMode === 'timespan')?.lhr);
          if (result.status === 'ok' && navigation.requests === null) result = { status: 'failed', reason: 'Missing Lighthouse navigation result' };
        } catch {
          if (result.status === 'ok') result = { status: 'failed', reason: 'Lighthouse report extraction failed' };
        }
      }
      const metrics = { ...navigation, INP: interaction.INP ?? null };
      const extracted = { ...conditions, ...result, raw, metrics, interaction: ctx.interaction?.name, navigationRequests, interactionRequests };
      await json(root + '.metrics.json', extracted);
      record(extracted);
    }
  } finally {
    await chrome?.close();
  }
}

export async function runLab(cfg) {
  const [{ default: puppeteer }, { chromium }, { startFlow }, { default: desktopConfig }] = await Promise.all([
    import('puppeteer-core'), import('playwright'), import('lighthouse'), import('lighthouse/core/config/desktop-config.js'),
  ]);
  const deps = { puppeteer, chromium, startFlow, desktopConfig };
  let failed = 0;
  for (let run = 1; run <= cfg.runs; run++) {
    for (const id of cfg.flows) {
      for (const profile of cfg.profiles) {
        for (const framework of cfg.frameworks) {
          await sample(deps, cfg, framework, id, profile, run, result => {
            if (result.status === 'failed') failed++;
            console.log([result.framework, result.flow, result.profile, result.cache, result.run, result.status].join(' '));
          });
        }
      }
    }
  }
  return failed;
}

if (isMain(import.meta.url)) cli(async () => { process.exitCode = (await runLab(options())) ? 1 : 0; });
