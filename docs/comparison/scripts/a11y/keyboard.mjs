import { resolve } from 'node:path';
import { browser, cli, failure, frontend, isMain, json, options } from '../common.mjs';
import { context, safeAssert } from '../flows/ui.mjs';

export function keyboardDriver(page, steps) {
  const keyboard = page.keyboard;
  const inspect = () => page.evaluate(() => {
    const target = document.activeElement;
    if (!target || target === document.body) return null;
    const css = getComputedStyle(target);
    const name = target.getAttribute('aria-label') || target.labels?.[0]?.textContent?.trim() ||
      (/^(BUTTON|A)$/.test(target.tagName) ? target.textContent.trim() : '');
    const outlined = css.outlineStyle !== 'none' && Number.parseFloat(css.outlineWidth) > 0 &&
      css.outlineColor !== 'transparent' && !/rgba\([^)]*, 0\)$/.test(css.outlineColor);
    return {
      control: target.tagName.toLowerCase(), name: name.slice(0, 100),
      outline: css.outline, boxShadow: css.boxShadow,
      focusVisible: target.matches(':focus-visible') && (outlined || css.boxShadow !== 'none'),
    };
  });

  async function reach(locator, label) {
    const step = { step: label, status: 'fail', tabOrder: [] };
    steps.push(step);
    const focusable = await locator.evaluate(target => target.tabIndex >= 0);
    safeAssert(focusable, 'The required control cannot receive keyboard focus');
    const focused = () => locator.evaluate(target => target === document.activeElement);
    const seen = new Set();
    for (let i = 0; i < 160; i++) {
      const current = await inspect();
      if (current) step.tabOrder.push(current);
      if (await focused()) {
        step.status = current?.focusVisible && step.tabOrder.every(item => item.focusVisible) ? 'pass' : 'fail';
        step.focusReached = true;
        return step;
      }
      const handle = await page.evaluateHandle(() => document.activeElement);
      const identity = await handle.evaluate(target => {
        const all = Array.from(document.querySelectorAll('*'));
        return all.indexOf(target);
      });
      await handle.dispose();
      if (seen.has(identity)) break;
      seen.add(identity);
      await keyboard.press('Tab');
    }
    safeAssert(false, 'The required control was unreachable using Tab');
  }

  return {
    async activate(locator, name) {
      const step = await reach(locator, name);
      const key = await locator.evaluate(target => target.getAttribute('role') === 'checkbox' ? 'Space' : 'Enter');
      step.key = key;
      await keyboard.press(key);
    },
    async type(locator, value) {
      const step = await reach(locator, 'Enter form value');
      await keyboard.press('ControlOrMeta+A');
      await keyboard.type(value);
      if (await locator.inputValue() !== value) {
        step.status = 'fail';
        safeAssert(false, 'Keyboard entry did not set the requested value');
      }
    },
    async select(locator, match) {
      const step = await reach(locator, 'Choose ' + match.label);
      const index = await locator.locator('option').evaluateAll((items, option) =>
        items.filter(item => !item.disabled).findIndex(item => item.value === option), match.value);
      await keyboard.press('Home');
      for (let i = 0; i < index; i++) await keyboard.press('ArrowDown');
      if (await locator.inputValue() !== match.value) {
        step.status = 'fail';
        safeAssert(false, 'The required option could not be selected with the keyboard');
      }
    },
  };
}

export async function runKeyboard(cfg) {
  if (cfg.role === 'operator') return 0;
  const chrome = await browser();
  const report = [];
  try {
    for (const framework of cfg.frameworks) {
      const app = await frontend(framework);
      for (const id of cfg.flows.filter(value => ['F2', 'F3', 'F5', 'F7'].includes(value))) {
        const session = await chrome.newContext({ viewport: { width: 1440, height: 900 } });
        const page = await session.newPage();
        page.setDefaultTimeout(10000);
        const ctx = context(framework);
        const steps = [];
        try {
          await app.login(page, ctx);
          await app.prepare(page, ctx, id);
          ctx.keyboard = keyboardDriver(page, steps);
          await app.flows[id](page, ctx);
          report.push({ framework, flow: id, completed: true, status: steps.some(step => step.status === 'fail') ? 'failed' : 'ok', steps });
        } catch (error) {
          report.push({ framework, flow: id, completed: false, steps, ...failure(error, ctx.step) });
        } finally {
          await session.close();
        }
      }
    }
  } finally {
    await chrome.close();
    await json(resolve(cfg.out, 'a11y', 'keyboard.json'), report);
  }
  return report.filter(row => row.status === 'failed').length;
}

if (isMain(import.meta.url)) cli(async () => { process.exitCode = (await runKeyboard(options())) ? 1 : 0; });
