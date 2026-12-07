import { resolve } from 'node:path';
import { browser, cleanUrl, cli, failure, frontend, isMain, json, options } from '../common.mjs';
import { context, routes } from '../flows/ui.mjs';

export async function measurePages(cfg) {
  const chrome = await browser();
  const results = [];
  try {
    for (const framework of cfg.frameworks) {
      const app = await frontend(framework);
      const ctx = context(framework);
      const session = await chrome.newContext();
      const page = await session.newPage();
      page.setDefaultTimeout(10000);
      const client = await session.newCDPSession(page);
      await client.send('Network.enable');
      await client.send('Network.setCacheDisabled', { cacheDisabled: true });
      const pages = [];
      const seen = new Set();
      const union = new Map();

      async function measure(label, navigate) {
        const assets = new Map();
        const pending = [];
        const onResponse = response => {
          if (new URL(response.url()).origin !== ctx.origin || !response.ok()) return;
          const type = response.request().resourceType();
          if (!['script', 'stylesheet', 'font', 'image'].includes(type) &&
              !/\/(?:_luxel\/m|manifests)\//.test(new URL(response.url()).pathname)) return;
          pending.push((async () => {
            const url = cleanUrl(response.url());
            const [body, sizes] = await Promise.all([response.body(), response.request().sizes()]);
            assets.set(url, { url, resourceType: type, decodedBytes: body.length, encodedBodyBytes: sizes.responseBodySize });
          })());
          pending.at(-1).catch(() => {});
        };
        page.on('response', onResponse);
        try {
          await navigate();
          await page.waitForLoadState('networkidle');
          await Promise.all(pending);
          for (const [url, asset] of assets) union.set(url, asset);
          pages.push({ page: label, url: cleanUrl(page.url()), status: 'ok',
            decodedBytes: [...assets.values()].reduce((sum, asset) => sum + asset.decodedBytes, 0),
            encodedBodyBytes: [...assets.values()].reduce((sum, asset) => sum + asset.encodedBodyBytes, 0),
            assets: [...assets.values()],
          });
        } catch (error) {
          pages.push({ page: label, ...failure(error, label) });
        } finally {
          page.off('response', onResponse);
        }
      }

      try {
        await measure('Login', () => page.goto(ctx.origin + routes[framework].login));
        await app.login(page, ctx);
        ctx.screen = async (_, label) => {
          if (seen.has(label)) return;
          seen.add(label);
          await measure(label, () => page.reload());
        };
        for (const id of ['B2', 'B4', 'B5', 'B7', 'B9', 'B10', 'S5']) {
          try {
            await app.flows[id](page, ctx);
          } catch (error) {
            pages.push({ flow: id, ...failure(error, ctx.step) });
          }
        }
      } catch (error) {
        pages.push(failure(error, 'Asset probe setup'));
      } finally {
        await session.close();
      }
      results.push({ framework, origin: ctx.origin, browser: chrome.version(), pages, uniqueAssets: union.size,
        uniqueDecodedBytes: [...union.values()].reduce((sum, asset) => sum + asset.decodedBytes, 0) });
    }
  } finally {
    await chrome.close();
    await json(resolve(cfg.out, 'code', 'client-assets.json'), results);
  }
  return results.some(row => row.pages.some(page => page.status === 'failed')) ? 1 : 0;
}

if (isMain(import.meta.url)) cli(async () => { process.exitCode = await measurePages(options()); });
