import { pending } from '../common.mjs';
import {
  action, cents, click, field, fill, fixture, heading, isToday, labelText, loginUI, money,
  row, safeAssert, screen, seed, select, state, visible, visit,
} from './ui.mjs';

export const login = (page, ctx) => loginUI(page, ctx.framework, ctx);

async function createGuide(page, ctx) {
  await visit(page, ctx, 'Guías');
  await click(ctx, 'Open new guide', action(page, /Nueva guía$/));
  const number = field(page, 'Número de guía');
  await screen(page, ctx, 'New guide', number);
  safeAssert(/^G\d{1,9}$/.test(await number.inputValue()), 'Suggested guide number is missing');
  safeAssert(isToday(await field(page, 'Fecha de entrega').inputValue()), 'Guide delivery date is not today in Lima');
  await fill(ctx, number, ctx.guideNumber);
  await select(ctx, field(page, 'Agencia'), seed.agency);
  const products = field(page, 'Producto');
  const setLine = async (index, quantity, rate, price) => {
    await select(ctx, products.nth(index), seed.products[index]);
    // Choosing a product prefills its price on the server; typing before that lands is overwritten.
    await settles(field(page, 'Precio al público en PEN').nth(index), price, 'Seed price was not prefilled');
    await type(ctx, field(page, 'Cantidad').nth(index), quantity);
    await type(ctx, field(page, 'Porcentaje de cobranza de la agencia').nth(index), rate);
    await settles(field(page, 'Cantidad').nth(index), quantity, 'Typed quantity was not kept');
  };
  await setLine(0, 10, 20, 3.5);
  await click(ctx, 'Add second product', action(page, '+ Añadir producto'));
  await products.nth(1).waitFor();
  await setLine(1, 5, 30, 4);
  await fill(ctx, field(page, 'Notas (opcional)'), ctx.tag);
  await click(ctx, 'Create guide', action(page, 'Crear guía'), true, async () => {
    await screen(page, ctx, 'Guide detail', heading(page, 'Líneas del registro'));
    await visible(labelText(page, ctx.guideNumber), 'Tagged guide number is missing');
    await visible(state(page, 'En venta'), 'Tagged guide is not En venta');
  });
}

// Luxel recalculates on the server; wait for a field to show the expected value.
async function settles(locator, expected, reason) {
  for (let i = 0; i < 50; i++) {
    if (Number(await locator.inputValue()) === expected) return;
    await locator.page().waitForTimeout(100);
  }
  safeAssert(false, reason);
}

// Luxel commits typed values on change or blur, so leave each field before the next step.
async function type(ctx, locator, value) {
  await fill(ctx, locator, value);
  await locator.blur();
}

async function movementEntry(page, ctx, product, kind, quantity, note) {
  await list(page, ctx, 'Inventario', product);
  await click(ctx, 'Open product movements', action(row(page, product), 'Abrir'));
  await screen(page, ctx, 'Product movements', heading(page, product));
  ctx.step = `Movement ${product} ${kind} ${quantity} ${note}`;
  const item = entries(page).filter({ hasText: kind }).filter({ hasText: note })
    .filter({ hasText: new RegExp('(?<![\\d.])' + quantity + '\\.00\\s+unidades') }).first();
  await visible(item, 'Expected automatic stock movement was unavailable');
}

async function openTaggedGuide(page, ctx) {
  await list(page, ctx, 'Guías');
  await fill(ctx, field(page, 'Buscar por código o nombre'), ctx.guideNumber);
  await click(ctx, 'Find tagged guide', action(page, 'Buscar'));
  await click(ctx, 'Open tagged guide', action(row(page, ctx.guideNumber), 'Abrir'));
  await screen(page, ctx, 'Guide detail', heading(page, 'Guía ' + ctx.guideNumber));
}

async function guideTransition(page, ctx, verb, after) {
  await click(ctx, verb + ' guide', action(page, verb));
  await screen(page, ctx, verb + ' confirmation', heading(page, '¿' + verb + ' la guía ' + ctx.guideNumber + '?'));
  await click(ctx, 'Confirm ' + verb.toLowerCase(), action(page, verb + ' guía'));
  await visible(state(page, after), 'Guide did not become ' + after);
}

async function createLiquidation(page, ctx, measured = false) {
  // S2.1: open the tagged En venta guide and the liquidation form for it.
  await openTaggedGuide(page, ctx);
  await click(ctx, 'Open liquidation form', action(page, 'Liquidar'));
  const returns = field(page, 'Devoluciones');
  const rates = field(page, '% Cobro agencia');
  await screen(page, ctx, 'New liquidation', returns.first());
  safeAssert(Number(await rates.nth(0).inputValue()) === 20 && Number(await rates.nth(1).inputValue()) === 30, 'Unexpected guide rates');
  // S2.2: 3 and 0 returns; raise the second rate to 35%, which yields S/ 1.40 per copy.
  await type(ctx, returns.nth(0), 3);
  await type(ctx, returns.nth(1), 0);
  await type(ctx, rates.nth(1), 35);
  await settles(field(page, 'Precio a liquidar').nth(1), 1.4, 'Liquidation price did not recalculate');
  await visible(page.getByText(/S\/\s*11\.90/).first(), 'Liquidation total did not recalculate');
  await fill(ctx, field(page, 'Observación'), ctx.tag);
  // S2.3: pay S/ 1.00 so the matching collection can later accept a S/ 10.00 partial payment.
  await type(ctx, field(page, 'Pago a cuenta (opcional)'), '1.00');
  await click(ctx, 'Create liquidation', action(page, 'Crear liquidación'), measured, async () => {
    await screen(page, ctx, 'Liquidation detail', heading(page, /^Liquidación #\d+$/));
    await visible(state(page, 'Liquidado'), 'The liquidation was not posted');
    await visible(state(page, 'Pendiente'), 'The liquidation has no pending collection');
    // Luxel's collection block shifts its labels by one fact (recorded parity gap), so check the amount only.
    await visible(page.getByText(/^S\/\s*1\.00$/).first(), 'Initial payment did not reach the collection');
  });
  ctx.liquidation = { number: ctx.guideNumber };
}

async function list(page, ctx, section, lookup) {
  await visit(page, ctx, section);
  if (lookup) await visible(row(page, lookup).first(), 'Seeded list row is missing');
}

async function inventory(page, ctx, measured = false) {
  await list(page, ctx, 'Inventario', seed.products[0]);
  const product = row(page, seed.products[0]);
  const stock = Number((await product.locator('td').nth(4).innerText()).replaceAll(',', ''));
  safeAssert(Number.isFinite(stock), 'Inventory stock was not readable');
  await click(ctx, 'Open product movements', action(product, 'Abrir'), measured,
    () => screen(page, ctx, 'Product movements', heading(page, seed.products[0])));
  return stock;
}

// Luxel's record lists have no accessible name and are told apart by their zone; the Next.js and Astro views label them.
const entries = page => page.locator('ul.record-entries[data-zone="items"] > li, ul[aria-label="Entradas del registro"] > li');
const editable = page => page.locator('ul.record-entries[data-zone="editable-movements"] > li, ul[aria-label="Movimientos de inventario editables"] > li');
// A row's identity: Luxel's data-key, or the edit link of the Next.js and Astro views.
const rowIds = page => editable(page).evaluateAll(items => items.map(item => item.dataset.key ?? item.querySelector('a[href]')?.getAttribute('href') ?? ''));

async function payments(page, ctx, item, secondary = false) {
  if (!item?.number) fixture('S3 requires a tagged pending collection created through S2');
  await list(page, ctx, 'Cobranzas');
  await select(ctx, field(page, 'Estado'), 'Pendiente');
  await fill(ctx, field(page, 'Agencia o guía'), item.number);
  await click(ctx, 'Find pending collection', action(page, 'Aplicar filtros'));
  const target = row(page, item.number).filter({ hasText: 'Pendiente' });
  await screen(page, ctx, 'Pending collection list', target);
  const cells = target.locator('td');
  const amount = cents(await cells.nth(3).innerText());
  const paid = cents(await cells.nth(4).innerText());
  const part = paid + (secondary ? 1 : 1000);
  safeAssert(part < amount, 'The collection cannot accept the requested partial payment');
  await click(ctx, 'Open matching collection', action(target, 'Abrir'));
  await screen(page, ctx, 'Collection detail', action(page, 'Registrar pago'));
  const input = field(page, 'Total pagado después de este pago');
  const submit = action(page, 'Guardar pago');
  const openPay = async () => {
    await click(ctx, 'Open payment form', action(page, 'Registrar pago'));
    await screen(page, ctx, 'Payment form', input);
  };
  await openPay();
  if (!secondary) {
    for (const invalid of [money(amount + 1), '-1.00', '1.001']) {
      await fill(ctx, input, invalid);
      await click(ctx, 'Check invalid cumulative payment', submit);
      await visible(page.locator('.status').filter({ hasText: /importe|monto|pago|inválid|decimal/i }).first(), 'Invalid payment was not refused');
    }
  }
  await fill(ctx, input, money(part));
  await click(ctx, 'Save partial payment', submit, true, async () => {
    await screen(page, ctx, 'Collection detail', action(page, 'Registrar pago'));
    const paidFact = page.locator('.detail-fact').filter({ has: labelText(page, 'Pagado') });
    await visible(paidFact.filter({ hasText: money(part) }), 'Updated cumulative payment is missing');
    await visible(state(page, 'Pendiente'), 'Collection is no longer pending after partial payment');
  });
  if (!secondary) {
    await openPay();
    await fill(ctx, input, money(amount));
    await click(ctx, 'Collect remaining balance', submit);
    await screen(page, ctx, 'Collected balance', state(page, 'Cobrado'));
  }
}

export const flows = {
  async S1(page, ctx) {
    // S1.1-S1.3: create the tagged two-line guide (measured) and check both dispatches.
    await createGuide(page, ctx);
    await movementEntry(page, ctx, seed.products[0], /Salida gu[ií]a/i, 10, seed.agency);
    await movementEntry(page, ctx, seed.products[1], /Salida gu[ií]a/i, 5, seed.agency);
    // S1.4: edit P1 to 8 and add P3 (2, 25%).
    await openTaggedGuide(page, ctx);
    await click(ctx, 'Edit guide', action(page, 'Editar'));
    await screen(page, ctx, 'Edit guide', heading(page, 'Editar guía ' + ctx.guideNumber));
    await type(ctx, field(page, 'Cantidad').nth(0), 8);
    await click(ctx, 'Add third product', action(page, '+ Añadir producto'));
    await field(page, 'Producto').nth(2).waitFor();
    await select(ctx, field(page, 'Producto').nth(2), seed.products[2]);
    await page.waitForTimeout(500);
    await type(ctx, field(page, 'Cantidad').nth(2), 2);
    await type(ctx, field(page, '% Cobro agencia').nth(2), 25);
    await click(ctx, 'Save guide changes', action(page, 'Guardar cambios'));
    await screen(page, ctx, 'Guide detail', heading(page, 'Guía ' + ctx.guideNumber));
    await visible(page.getByRole('listitem').filter({ hasText: seed.products[2] }).first(), 'The added line is missing');
    await visible(page.getByRole('listitem').filter({ hasText: seed.products[0] }).filter({ hasText: /8\.00 entregados/ }).first(), 'The edited quantity is missing');
    // S1.5: annul, check the stock return, reactivate and check the new dispatch.
    await guideTransition(page, ctx, 'Anular', 'Anulada');
    safeAssert(await action(page, 'Editar').count() === 0, 'Edit is offered on an annulled guide');
    await movementEntry(page, ctx, seed.products[0], /Devoluci[oó]n|Ingreso/i, 8, 'Guía anulada');
    await openTaggedGuide(page, ctx);
    await guideTransition(page, ctx, 'Reactivar', 'En venta');
    await movementEntry(page, ctx, seed.products[0], /Salida gu[ií]a/i, 8, 'Guía reactivada');
    // S1.6: a duplicate number is refused with the backend message and the draft is kept.
    await openTaggedGuide(page, ctx);
    await click(ctx, 'Edit guide', action(page, 'Editar'));
    const number = field(page, 'N° de guía');
    await screen(page, ctx, 'Edit guide', number);
    await type(ctx, number, 'G000011');
    await click(ctx, 'Check duplicate guide number', action(page, 'Guardar cambios'));
    await visible(page.getByRole('alert').or(page.locator('.status')).filter({ hasText: /ya existe.*G000011/i }).first(), 'Duplicate guide number was not refused');
    safeAssert(await number.inputValue() === 'G000011', 'Unexpected form value');
    await screen(page, ctx, 'Duplicate guide number validation');
    return ctx.interaction;
  },
  async S2(page, ctx) {
    await createLiquidation(page, ctx, true);
    // S2.3: the return reaches the kardex.
    await movementEntry(page, ctx, seed.products[0], /Devoluci[oó]n/i, 3, seed.agency);
    // S2.4: annul the liquidation; its collection is annulled too.
    await list(page, ctx, 'Liquidaciones');
    await fill(ctx, field(page, 'Buscar por código o nombre'), ctx.guideNumber);
    await click(ctx, 'Find tagged liquidation', action(page, 'Buscar'));
    await click(ctx, 'Open tagged liquidation', action(row(page, ctx.guideNumber).first(), 'Abrir'));
    await screen(page, ctx, 'Liquidation detail', heading(page, /^Liquidación #\d+$/));
    await click(ctx, 'Annul liquidation', action(page, 'Anular'));
    await screen(page, ctx, 'Annul confirmation', heading(page, /^¿Anular la liquidación #\d+\?$/));
    await click(ctx, 'Confirm annulment', action(page, 'Anular liquidación'));
    await visible(state(page, 'Anulada'), 'The liquidation was not annulled');
    return ctx.interaction;
  },
  async S3(page, ctx) {
    await payments(page, ctx, ctx.liquidation);
    return ctx.interaction;
  },
  async S4(page, ctx) {
    if (ctx.role === 'operator') {
      await visible(labelText(page, 'Operador').first(), 'Sign in with an OPERADOR account for the role check');
      await inventory(page, ctx);
      safeAssert(await action(page, 'Registrar movimiento manual').count() === 0, 'Manual movement creation is offered to OPERADOR');
      safeAssert(await action(page, 'Editar').count() === 0, 'Manual movement editing is offered to OPERADOR');
      const response = await page.goto(ctx.origin + '/dom/movement-form-es');
      const refused = response && [401, 403, 404].includes(response.status());
      safeAssert(refused || !(await field(page, 'Cantidad').isVisible()), 'Manual movement form was accessible to OPERADOR');
      await screen(page, ctx, 'Operator movement access refusal');
      return;
    }
    const initialStock = await inventory(page, ctx);
    if (ctx.guide && ctx.liquidation) {
      await visible(entries(page).filter({ hasText: /Salida gu[ií]a.*10\.00/i }).first(), 'Guide dispatch is missing');
      await visible(entries(page).filter({ hasText: /Devoluci[oó]n.*3\.00/i }).first(), 'Liquidation return is missing');
    } else {
      (ctx.unverified ??= []).push('Automatic movements from tagged S1/S2, pending the selected-flows build');
    }
    const register = action(page, 'Registrar movimiento manual');
    const previous = await rowIds(page);
    await click(ctx, 'Open manual movement form', register);
    const quantity = field(page, 'Cantidad');
    const submit = action(page, 'Guardar movimiento');
    await screen(page, ctx, 'New manual movement', quantity);
    await select(ctx, field(page, 'Tipo de movimiento'), 'INGRESO');
    await fill(ctx, quantity, 50);
    await fill(ctx, field(page, 'Notas'), ctx.tag);
    await click(ctx, 'Save 50-unit receipt', submit, true, () => screen(page, ctx, 'Product movements', register));
    const movement = entries(page).filter({ hasText: ctx.tag });
    await visible(movement.filter({ hasText: /50\.00/ }), 'New tagged receipt is missing');
    const added = (await rowIds(page)).filter(id => id && !previous.includes(id));
    safeAssert(added.length === 1, 'The tagged receipt could not be identified');
    safeAssert(await inventory(page, ctx) === initialStock + 50, 'Stock did not increase by 50');
    const editRow = editable(page).and(page.locator('[data-key="' + added[0] + '"], :has(> a[href="' + added[0] + '"]), :has(a[href="' + added[0] + '"])'));
    await click(ctx, 'Edit tagged movement', action(editRow, 'Editar'));
    await screen(page, ctx, 'Edit manual movement', quantity);
    safeAssert(Number(await quantity.inputValue()) === 50, 'Incorrect receipt was opened');
    await fill(ctx, quantity, 40);
    await click(ctx, 'Save 40-unit receipt', submit);
    await screen(page, ctx, 'Product movements', register);
    await visible(movement.filter({ hasText: /40\.00/ }), 'Edited tagged receipt is missing');
    safeAssert(await inventory(page, ctx) === initialStock + 40, 'Stock did not reflect the edited receipt');
    return ctx.interaction;
  },
  async S5() {
    // Open Dashboard de cobranza as ADMIN. Verify the four KPIs, three charts and agency table.
    // Check that the dashboard is refused for OPERADOR.
    throw pending('luxel', 'S5');
  },
  async S6() {
    // Download the tagged guide and liquidation PDFs, check filenames and PDF structure.
    // Check unauthenticated refusal and record the available print behavior.
    throw pending('luxel', 'S6');
  },
  B1: (page, ctx) => loginUI(page, ctx.framework, ctx),
  B2: (page, ctx) => list(page, ctx, 'Agencias', seed.agency),
  async B3(page, ctx) {
    await list(page, ctx, 'Agencias');
    await click(ctx, 'Open agency form', action(page, 'Nueva agencia'));
    const name = 'Agencia ' + ctx.tag;
    await screen(page, ctx, 'New agency', field(page, 'Nombre de la agencia'));
    await fill(ctx, field(page, 'Nombre de la agencia'), name);
    await click(ctx, 'Save agency', action(page, 'Guardar cambios'), true,
      () => screen(page, ctx, 'Agency detail', heading(page, name)));
    return ctx.interaction;
  },
  B4: (page, ctx) => list(page, ctx, 'Productos', seed.products[0]),
  async B5(page, ctx) {
    await list(page, ctx, 'Guías');
    await fill(ctx, field(page, 'Buscar por código o nombre'), 'G000011');
    await click(ctx, 'Locate seeded guide', action(page, 'Buscar'));
    await click(ctx, 'Open seeded guide', action(row(page, 'G000011'), 'Abrir'), true,
      () => screen(page, ctx, 'Guide detail', heading(page, 'Líneas del registro')));
    return ctx.interaction;
  },
  async B6(page, ctx) {
    await createGuide(page, ctx);
    return ctx.interaction;
  },
  async B7(page, ctx) {
    await list(page, ctx, 'Liquidaciones');
    await fill(ctx, field(page, 'Buscar por código o nombre'), 'G000006');
    await click(ctx, 'Locate seeded liquidation', action(page, 'Buscar'));
    await click(ctx, 'Open seeded liquidation', action(row(page, 'G000006'), 'Abrir'), true,
      () => screen(page, ctx, 'Liquidation detail', action(page, 'Abrir guía')));
    return ctx.interaction;
  },
  async B8(page, ctx) {
    // The demo includes one pending collection for G000008. Keep the increment small for repeated runs.
    await payments(page, ctx, { number: 'G000008' }, true);
    return ctx.interaction;
  },
  async B9(page, ctx) {
    await inventory(page, ctx, true);
    return ctx.interaction;
  },
  async B10(page, ctx) {
    if (ctx.entry === 'Usuarios') return screen(page, ctx, 'Users list', heading(page, 'Usuarios'));
    // In the Luxel UI the first entry to Usuarios is on Resumen.
    if (!/\/dom\/dashboard(?:-es)?$/.test(new URL(page.url()).pathname)) {
      await visit(page, ctx, 'home', heading(page, 'Centro de distribución'));
    }
    await click(ctx, 'Open users list', action(page, 'Gestionar usuarios'), true,
      () => screen(page, ctx, 'Users list', heading(page, 'Usuarios')));
    return ctx.interaction;
  },
};

export async function prepare(page, ctx, id) {
  // Same fixtures as the Next and Astro drivers: a tagged guide, and its liquidation except for S2.
  if (ctx.role === 'operator' || !['S2', 'S3', 'S4', 'S6', 'B8'].includes(id)) return;
  await createGuide(page, ctx);
  ctx.guide = { number: ctx.guideNumber };
  if (id !== 'S2') await createLiquidation(page, ctx);
}
