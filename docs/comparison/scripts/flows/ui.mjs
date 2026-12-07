import { base, credentials, runId } from '../common.mjs';

export const seed = { agency: 'Agencia Miraflores', products: ['El Comercio', 'Gestión', 'Perú21'] };
export const routes = {
  luxel: { login: '/dom/login-es', home: '/dom/dashboard-es', Agencias: '/dom/agencies-es', Productos: '/dom/products-es', Guías: '/dom/guides-es', Liquidaciones: '/dom/liquidations-es', Cobranzas: '/dom/collections-es', Inventario: '/dom/inventory-es', Usuarios: '/dom/users-es' },
  next: { login: '/login', home: '/', Agencias: '/agencias', Productos: '/productos', Guías: '/guias', Liquidaciones: '/liquidaciones', Cobranzas: '/cobranzas', Inventario: '/inventario', Usuarios: '/usuarios', dashboard: '/reportes/dashboard-cobranza' },
};
routes.astro = routes.next;
export const entries = { S1: 'Guías', S2: 'Guías', S3: 'Cobranzas', S4: 'Inventario', S5: 'dashboard', S6: 'Guías', B1: 'login', B2: 'Agencias', B3: 'Agencias', B4: 'Productos', B5: 'Guías', B6: 'Guías', B7: 'Liquidaciones', B8: 'Cobranzas', B9: 'Inventario', B10: 'Usuarios' };
export const field = (scope, name) => scope.getByLabel(name, { exact: typeof name === 'string' });
export const heading = (page, name) => page.getByRole('heading', { name, exact: typeof name === 'string' });
export const labelText = (page, name) => page.getByText(name, { exact: typeof name === 'string' });
// Luxel renders actions as buttons; the Next.js and Astro views render navigation as links. Without a role, accept either.
export const action = (scope, name, role) => {
  const options = { name, exact: typeof name === 'string' };
  return role ? scope.getByRole(role, options) : scope.getByRole('button', options).or(scope.getByRole('link', options));
};
export const row = (page, text) => page.locator('tbody tr').filter({ hasText: text });
// The pinned Next.js has no <main> landmark, so fall back to the body when a page has none.
export const state = (page, text) => page.locator('main, body:not(:has(main))').first().getByText(text, { exact: true }).first();
export const safeAssert = (ok, reason) => {
  if (!ok) throw Object.assign(new Error(reason), { safeReason: reason });
};

export function fixture(reason) {
  throw Object.assign(new Error(reason), { name: 'MissingFixture' });
}

export function context(framework, hooks = {}) {
  const id = hooks.runId ?? runId();
  return {
    framework, origin: base(framework), runId: id, tag: 'cmp-' + id,
    guideNumber: 'G' + (100000000 + Number.parseInt(id.slice(0, 11), 16) % 900000000),
    ...hooks,
  };
}

export async function screen(page, ctx, name, ready) {
  ctx.step = name;
  if (ready) await ready.waitFor({ state: 'visible' });
  await ctx.screen?.(page, name);
}

export async function click(ctx, name, locator, measured = false, after) {
  ctx.step = name;
  await locator.waitFor({ state: 'visible' });
  const perform = () => ctx.keyboard ? ctx.keyboard.activate(locator, name) : locator.click();
  if (measured) {
    const interaction = { name, click: perform };
    ctx.interaction = interaction;
    if (ctx.measure) return ctx.measure(interaction, after);
  }
  await perform();
  await after?.();
}

export async function fill(ctx, locator, value) {
  await locator.waitFor({ state: 'visible' });
  if (ctx.keyboard) return ctx.keyboard.type(locator, String(value));
  await locator.fill(String(value));
}

export async function select(ctx, locator, option) {
  const want = String(option).toLowerCase();
  // Options can arrive after the field renders (client-loaded lists), so wait briefly for the wanted one.
  let choices = [];
  for (let i = 0; i < 50; i++) {
    choices = await locator.locator('option').evaluateAll(items => items.map(item => ({ label: item.label, value: item.value })));
    if (choices.some(item => item.label.toLowerCase() === want || item.value.toLowerCase() === want)) break;
    await locator.page().waitForTimeout(100);
  }
  // Luxel item keys are lowercase, so compare labels and values without case.
  const match = choices.find(item => item.label.toLowerCase() === want || item.value.toLowerCase() === want);
  safeAssert(match, 'Expected seeded option was unavailable');
  if (ctx.keyboard) return ctx.keyboard.select(locator, match);
  return locator.selectOption(match.value);
}

export async function visible(locator, reason) {
  try {
    await locator.waitFor({ state: 'visible', timeout: 5000 });
  } catch {
    safeAssert(false, reason);
  }
}

export async function visit(page, ctx, section, ready = heading(page, section)) {
  ctx.step = 'Open ' + section;
  const path = routes[ctx.framework][section];
  if (ctx.entry === section) ctx.entry = undefined;
  else if (ctx.framework === 'luxel' || ctx.keyboard) {
    const name = section === 'home' ? (ctx.framework === 'next' ? /Inicio/ : 'Resumen') : section;
    const control = action(page, ctx.framework === 'next' && typeof name === 'string' ? new RegExp(name + '$') : name,
      ctx.framework === 'luxel' ? 'button' : 'link');
    await click(ctx, 'Open ' + section, control);
  } else {
    await page.goto(new URL(path, ctx.origin).href);
  }
  await screen(page, ctx, section, ready);
}

export async function loginUI(page, framework, ctx = context(framework)) {
  const { username, password } = credentials();
  const path = routes[framework].login;
  const expected = framework === 'luxel' ? /\/dom\/dashboard(?:-es)?(?:\?|$)/ : /\/$/;
  if (ctx.entry === 'login') ctx.entry = undefined;
  else await page.goto(new URL(path, ctx.origin).href);
  await screen(page, ctx, 'Login', field(page, 'Usuario'));
  await fill(ctx, field(page, 'Usuario'), username);
  await fill(ctx, field(page, 'Contraseña'), password);
  const button = action(page, framework === 'next' ? /^(Ingresar|Iniciar sesión)$/ : 'Iniciar sesión');
  await click(ctx, 'Sign in', button, Boolean(ctx.measureLogin), async () => {
    await page.waitForURL(expected);
    const shell = action(page, framework === 'next' ? /Agencias$/ : 'Agencias', framework === 'luxel' ? 'button' : 'link').first();
    await screen(page, ctx, 'Authenticated shell', shell);
  });
  return ctx.interaction;
}

export function cents(text) {
  const match = text?.match(/(?:S\/\s*)?([\d,]+)\.(\d{2})\b/);
  safeAssert(match, 'Could not read an amount from the UI');
  return Number(match[1].replaceAll(',', '')) * 100 + Number(match[2]);
}

export const money = amount => (amount / 100).toFixed(2);
export const isToday = (value, timeZone = 'America/Lima') => {
  const local = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  return value === local;
};
