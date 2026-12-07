import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { base, browser, cli, failure, frontend, isMain, json, options } from '../common.mjs';
import { routes } from '../flows/ui.mjs';

export async function tokenFacts(page, cookies) {
  const readable = await page.evaluate(() => {
    const jwt = /(?:^|[^A-Za-z0-9_.-])[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+(?:$|[^A-Za-z0-9_.-])/;
    const search = (storage) => Object.values(storage).some(value => jwt.test(value));
    return {
      localStorage: search(localStorage),
      sessionStorage: search(sessionStorage),
      documentCookie: document.cookie.split(';').some(entry => jwt.test(entry.slice(entry.indexOf('=') + 1))),
    };
  });
  return { readable, cookies: cookies.map(({ name, httpOnly, secure, sameSite }) => ({ name, httpOnly, secure, sameSite })) };
}

function jar(cookies) {
  return ['# Netscape HTTP Cookie File', ...cookies.map(cookie => {
    return [cookie.domain, cookie.domain.startsWith('.') ? 'TRUE' : 'FALSE', cookie.path,
      cookie.secure ? 'TRUE' : 'FALSE', Math.max(0, Math.floor(cookie.expires)), cookie.name, cookie.value].join('\t');
  }), ''].join('\n');
}

const trackedHeaders = [
  'content-security-policy', 'strict-transport-security', 'x-frame-options', 'x-content-type-options',
  'referrer-policy', 'permissions-policy', 'cache-control',
];

function getHeaders(path, cookieJar) {
  return new Promise((resolve, reject) => {
    const child = spawn('curl', ['--silent', '--show-error', '--max-time', '30', '--dump-header', '-', '--output', '/dev/null',
      ...(cookieJar ? ['--cookie', '/dev/stdin'] : []), path], { stdio: ['pipe', 'pipe', 'ignore'] });
    child.stdin.on('error', () => {});
    child.stdin.end(cookieJar);
    let block = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', chunk => { block += chunk; });
    child.once('error', reject);
    child.once('close', code => {
      if (code !== 0) return reject(new Error('curl failed'));
      const lines = block.trim().split(/\r?\n\r?\n/).at(-1).split(/\r?\n/);
      const headers = Object.fromEntries(trackedHeaders.map(header => [header, []]));
      for (const line of lines.slice(1)) {
        const colon = line.indexOf(':');
        const name = line.slice(0, colon).toLowerCase();
        if (Object.hasOwn(headers, name)) headers[name].push(line.slice(colon + 1).trim());
      }
      const csp = headers['content-security-policy'];
      headers['frame-ancestors'] = csp.flatMap(value => value.match(/(?:^|;)\s*frame-ancestors[^;]*/gi) ?? []).map(value => value.replace(/^;\s*/, ''));
      resolve({ statusCode: Number(lines[0].split(' ')[1]), headers });
    });
  });
}

export async function runSecurity(cfg, { headers = false } = {}) {
  const chrome = await browser();
  const report = [];
  try {
    for (const framework of cfg.frameworks) {
      const session = await chrome.newContext();
      const page = await session.newPage();
      page.setDefaultTimeout(10000);
      const app = await frontend(framework);
      const site = base(framework);
      const result = { framework, status: 'ok' };
      try {
        if (headers) result.loginPage = await getHeaders(site + routes[framework].login);
        await app.login(page);
        const cookies = await session.cookies(site);
        Object.assign(result, await tokenFacts(page, cookies));
        if (headers) {
          result.authenticatedPage = await getHeaders(site + routes[framework].Agencias, jar(cookies));
          if (framework === 'next') result.authenticatedPage.kind = 'Client-authenticated route shell; curl observes the document response';
        }
      } catch (error) {
        Object.assign(result, failure(error, 'Login or header collection'));
      } finally {
        report.push(result);
        await session.close();
      }
    }
  } finally {
    await chrome.close();
    await json(resolve(cfg.out, 'security', headers ? 'headers.json' : 'token.json'), report);
    if (headers) {
      const facts = report.map(({ loginPage, authenticatedPage, ...result }) => result);
      await json(resolve(cfg.out, 'security', 'token.json'), facts);
    }
  }
  return report.filter(row => row.status === 'failed').length;
}

if (isMain(import.meta.url)) cli(async () => {
  const args = process.argv.slice(2);
  const headers = args[0] === '--headers';
  if (headers) args.shift();
  process.exitCode = (await runSecurity(options(args), { headers })) ? 1 : 0;
});
