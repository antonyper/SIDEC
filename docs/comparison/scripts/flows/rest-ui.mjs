import { createHash } from 'node:crypto';
import {
  action, cents, click, field, fill, heading, isToday, labelText, loginUI, money, row, safeAssert,
  routes, screen, seed, select, state, visible, visit,
} from './ui.mjs';

const bodyRows = scope => scope.locator('tbody tr');
const apiMutation = (page, method, resource) => {
  const response = page.waitForResponse(candidate => new URL(candidate.url()).pathname === '/api' + resource &&
    candidate.request().method() === method && candidate.ok());
  response.catch(() => {});
  return response;
};
const lineIds = response => response.json().then(guide => guide.detalles.map(detail => String(detail.id)));
const valueIs = async (locator, expected) => {
  const actual = await locator.inputValue();
  safeAssert(typeof expected === 'number' ? Number(actual) === expected : actual === expected, 'Unexpected form value');
};

export function restFlows(framework) {
  const next = framework === 'next';
  const control = (scope, name, nextRole = 'button') => action(scope, name, next ? nextRole : 'link');
  const detailTitle = number => next ? 'Guía ' + number : number;
  const guideInput = page => field(page, next ? /N° de guía/ : 'Número de guía');
  const guideNotes = (page, editing) => field(page, next || editing ? 'Observación' : 'Notas (opcional)');
  const line = (page, index) => (
    next ? bodyRows(page) : page.getByRole('group', { name: 'Líneas de productos' }).locator('.guide-line-card')
  ).nth(index);
  // The pinned Next.js may list an edited guide's lines in backend order, so find a line by its selected product.
  const lineOf = async (page, product) => {
    const lines = next ? bodyRows(page) : page.getByRole('group', { name: 'Líneas de productos' }).locator('.guide-line-card');
    const index = (await lines.locator('select').evaluateAll(items => items.map(item => item.selectedOptions[0]?.label ?? '')))
      .findIndex(label => label.startsWith(product));
    safeAssert(index >= 0, 'Guide line was not found by product');
    return line(page, index);
  };
  const lineQty = (card) => next ? card.getByRole('spinbutton').nth(0) : field(card, 'Cantidad');
  const lineAdd = page => action(page, next ? '+ Agregar producto' : '+ Añadir producto');
  const errors = page => next ? page.locator('.error-banner') : page.getByRole('alert');
  const stateControl = (page, name) => control(page, name);
  const inventoryOpen = page => control(page, next ? /Registrar movimiento$/ : 'Registrar movimiento manual', 'button');
  const guideReady = page => heading(page, 'Productos entregados');

  async function picker(ctx, scope, input, name) {
    await fill(ctx, input, name);
    await click(ctx, 'Choose ' + name + ' in picker', labelText(scope, name));
  }

  async function setGuideLine(page, ctx, index, quantity, rate, editing = false) {
    const card = line(page, index);
    const name = seed.products[index];
    if (next && !editing) {
      await picker(ctx, card, card.getByPlaceholder('Escribe para buscar…'), name);
    } else {
      await select(ctx, next ? card.getByRole('combobox') : field(card, 'Producto'), name);
    }
    const price = next ? card.getByRole('spinbutton').nth(1) : field(card, 'Precio al público en PEN');
    await valueIs(price, [3.5, 4, 1][index]);
    await fill(ctx, lineQty(card), quantity);
    await fill(ctx, next ? card.getByRole('spinbutton').nth(2) : field(card, 'Porcentaje de cobranza de la agencia'), rate);
  }

  async function guideDetail(page, ctx, number, expectedLines) {
    await page.waitForURL(/\/guias\/\d+$/);
    await visible(labelText(page, detailTitle(number)).first(), 'Tagged guide detail was not rendered');
    await visible(guideReady(page), 'Guide product table was not rendered');
    const table = page.locator('table').first();
    for (let index = 0; index < expectedLines.length; index++) {
      const product = row(table, seed.products[index]);
      await visible(product.locator('td').nth(1).filter({ hasText: new RegExp('^' + expectedLines[index] + '$') }), 'Wrong delivered quantity');
    }
    safeAssert(await bodyRows(table).count() === expectedLines.length, 'Wrong number of delivered lines');
    await screen(page, ctx, 'Guide detail');
  }

  async function openGuide(page, ctx, guide = ctx.guide) {
    if (ctx.keyboard) {
      await visit(page, ctx, 'Guías');
      if (next) await fill(ctx, page.getByPlaceholder(/Buscar/), guide.number);
      else {
        await fill(ctx, field(page, 'Buscar por código o nombre'), guide.number);
        await click(ctx, 'Find tagged guide', action(page, 'Buscar'));
      }
      await click(ctx, 'Open tagged guide', action(row(page, guide.number), next ? 'Ver' : 'Abrir', 'link'));
    } else if (new URL(page.url()).pathname !== guide.path) {
      await page.goto(new URL(guide.path, ctx.origin).href);
    }
    await visible(guideReady(page), 'Guide detail was unavailable');
    await screen(page, ctx, 'Guide detail');
  }

  async function createGuide(page, ctx, measured = false) {
    // S1.1: inspect the suggested number and keep today's delivery date.
    await visit(page, ctx, 'Guías');
    await click(ctx, 'Open new guide', action(page, /Nueva guía$/, 'link'));
    await screen(page, ctx, 'New guide', guideInput(page));
    await page.waitForFunction(() => [...document.querySelectorAll('input')].some(input => /^G\d{1,9}$/.test(input.value)));
    const date = await field(page, next ? /Fecha/ : 'Fecha de entrega').inputValue();
    safeAssert(isToday(date, next ? 'UTC' : 'America/Lima'), 'Unexpected default delivery date');
    const guide = { number: ctx.guideNumber };
    await fill(ctx, guideInput(page), guide.number);
    // S1.2: choose the agency and enter 10 × 20% and 5 × 30%, using the prefilled prices.
    if (next) await picker(ctx, page, page.getByPlaceholder(/Escribe para buscar una agencia/), seed.agency);
    else await select(ctx, field(page, 'Agencia'), seed.agency);
    await setGuideLine(page, ctx, 0, 10, 20);
    await click(ctx, 'Add second product', lineAdd(page));
    await setGuideLine(page, ctx, 1, 5, 30);
    // Next 9a4dfc1 shows the agency unit price; the Luxel-aligned form shows each line's agency total instead.
    for (const [index, amount] of (next ? ['0.70', '1.20'] : ['7.00', '6.00']).entries()) {
      const card = line(page, index);
      await visible(card.getByText(new RegExp(amount.replace('.', '\\.'))).first(), 'Agency line amount did not recalculate');
    }
    if (!next) await visible(page.locator('.luxel-calc-total').getByText('13.00', { exact: true }), 'Guide total did not recalculate');
    await fill(ctx, guideNotes(page, false), ctx.tag);
    // S1.3: save and check both delivered lines and the state.
    const created = next ? apiMutation(page, 'POST', '/guias') : undefined;
    await click(ctx, 'Create guide', action(page, 'Crear guía'), measured, async () => {
      await guideDetail(page, ctx, guide.number, [10, 5]);
      await visible(state(page, 'En venta'), 'The new guide is not En venta');
    });
    guide.path = new URL(page.url()).pathname;
    if (created) guide.lines = await lineIds(await created);
    ctx.guide = guide;
    return guide;
  }

  async function inventory(page, ctx, product = seed.products[0], measured = false) {
    await visit(page, ctx, 'Inventario');
    const productRow = row(page, product);
    await productRow.waitFor();
    const stock = Number((await productRow.locator('td').nth(next ? 2 : 4).innerText()).replaceAll(',', ''));
    safeAssert(Number.isFinite(stock), 'Inventory stock was not readable');
    await click(ctx, 'Open product movements', action(productRow, next ? 'Ver' : 'Abrir', 'link'), measured,
      () => screen(page, ctx, 'Product movements', heading(page, next ? new RegExp('Movimientos.*' + product) : product)));
    await visible((next ? bodyRows(page) : page.getByRole('list', { name: 'Entradas del registro' }).getByRole('listitem')).first(), 'Movement history was unavailable');
    return stock;
  }

  async function movement(page, ctx, product, kind, quantity, note) {
    await inventory(page, ctx, product);
    const entries = next ? bodyRows(page) : page.getByRole('list', { name: 'Entradas del registro' }).getByRole('listitem');
    const matching = entries.filter({ hasText: kind }).filter({ hasText: note });
    const item = (next
      ? matching.filter({ has: page.locator('td:nth-child(3)').filter({ hasText: quantity }) })
      : matching.filter({ hasText: new RegExp(quantity.source + '\\s+unidades', quantity.flags) })).first();
    await visible(item, 'Expected automatic stock movement was unavailable');
    safeAssert(await action(item, 'Editar', next ? 'button' : 'link').count() === 0, 'Automatic movement offers editing');
  }

  async function transition(page, ctx, verb, subject, ready) {
    await click(ctx, verb + ' ' + subject, stateControl(page, verb));
    await screen(page, ctx, verb + ' confirmation', heading(page, new RegExp('¿' + verb + ' la ' + subject)));
    await click(ctx, 'Confirm ' + verb.toLowerCase(), action(page, verb + ' ' + subject), false, ready);
  }

  async function createLiquidation(page, ctx, { validate = false, measured = false } = {}) {
    // S2.1: open the tagged En venta guide and inspect the delivered lines.
    await openGuide(page, ctx);
    await click(ctx, 'Open liquidation form', action(page, 'Liquidar', 'link'));
    await screen(page, ctx, 'New liquidation', field(page, /Guía a liquidar/));
    // Next.js loads the guide list and the selected guide on the client; a click before they settle is lost.
    await page.waitForLoadState('networkidle');
    const card = index => next ? row(page, seed.products[index]) : page.getByRole('group', { name: seed.products[index], exact: true });
    const input = (index, name, position) => next ? card(index).getByRole('spinbutton').nth(position) : field(card(index), name);
    const returns = index => input(index, 'Devoluciones', 0);
    await returns(0).waitFor();
    await valueIs(input(0, '% Cobro agencia', 1), 20);
    await valueIs(input(1, '% Cobro agencia', 1), 30);
    safeAssert(Number(await returns(0).getAttribute('max')) === 10, 'Unexpected delivered quantity for the first line');
    // S2.2: 3 and 0 returns; raise the second rate to 35%, which yields S/ 1.40 per copy.
    await fill(ctx, returns(0), 3);
    await fill(ctx, returns(1), 0);
    await fill(ctx, input(1, '% Cobro agencia', 1), 35);
    await valueIs(input(1, 'Precio a liquidar (PEN)', 2), 1.4);
    for (const [index, sold, rate, subtotal] of [[0, '7', '70%', '4.90'], [1, '5', '100%', '7.00']]) {
      await visible(card(index).getByText(sold, { exact: true }).first(), 'Wrong number of copies sold');
      await visible(card(index).getByText(rate, { exact: true }).first(), 'Wrong sold percentage');
      await visible(card(index).getByText(new RegExp(subtotal.replace('.', '\\.'))).first(), 'Wrong liquidation subtotal');
    }
    if (await action(card(2), 'Quitar').count()) await click(ctx, 'Exclude the third guide line', action(card(2), 'Quitar'));
    await visible(labelText(page, /^Total a cobrar/).first(), 'Liquidation total was unavailable');
    await visible(labelText(page, /^(?:S\/\s*)?11\.90$/).first(), 'Liquidation total did not recalculate');
    const payment = next ? page.getByPlaceholder('Dejar vacío si se cobra todo') : field(page, 'Pago a cuenta (opcional)');
    const submit = action(page, 'Crear liquidación');
    await fill(ctx, field(page, 'Observación'), ctx.tag);
    // S2.5: submit over the total only as a validation case. Next's native max blocks it.
    if (validate) {
      await fill(ctx, payment, '11.91');
      await click(ctx, 'Check overpayment is refused', submit);
      if (next) safeAssert(await payment.evaluate(input => input.validity.rangeOverflow), 'Overpayment was accepted by the form');
      else await visible(errors(page).filter({ hasText: /pago a cuenta.*mayor/i }), 'Overpayment was not refused');
      await screen(page, ctx, 'Liquidation overpayment validation');
      await valueIs(returns(0), 3);
    }
    // S2.3: pay S/ 1.00 so the matching collection can later accept a S/ 10.00 partial payment.
    await fill(ctx, payment, '1.00');
    await click(ctx, 'Create liquidation', submit, measured, async () => {
      await page.waitForURL(/\/liquidaciones\/\d+$/);
      await visible(state(page, 'Liquidado'), 'The liquidation was not posted');
      await visible(state(page, 'Pendiente'), 'The liquidation has no pending collection');
      await screen(page, ctx, 'Liquidation detail', heading(page, 'Cobranza'));
      const paid = page.locator(next ? '.stat-card' : '.detail-fact').filter({ has: labelText(page, 'A cuenta') });
      await visible(paid.filter({ hasText: 'S/ 1.00' }), 'Initial payment did not reach the collection');
    });
    const path = new URL(page.url()).pathname;
    ctx.liquidation = { path, id: path.split('/').at(-1), number: ctx.guide.number };
    return ctx.liquidation;
  }

  async function openLiquidation(page, ctx) {
    if (!ctx.keyboard) await page.goto(new URL(ctx.liquidation.path, ctx.origin).href);
    else {
      await visit(page, ctx, 'Liquidaciones');
      if (!next) {
        await fill(ctx, field(page, 'Buscar por código o nombre'), ctx.guide.number);
        await click(ctx, 'Find tagged liquidation', action(page, 'Buscar'));
      }
      await click(ctx, 'Open tagged liquidation', action(row(page, next ? ctx.tag : ctx.guide.number).first(), next ? 'Ver' : 'Abrir', 'link'));
    }
    await screen(page, ctx, 'Liquidation detail', heading(page, 'Cobranza'));
  }

  async function collectionList(page, ctx, item) {
    await visit(page, ctx, 'Cobranzas');
    const filter = next ? page.getByRole('combobox') : field(page, 'Estado');
    await filter.waitFor();
    await select(ctx, filter, 'PENDIENTE');
    if (!next) {
      await fill(ctx, field(page, 'Agencia o guía'), item.number);
      await click(ctx, 'Filter pending collection', action(page, 'Aplicar filtros'));
    }
    const target = row(page, next ? exactLiquidation(item.id) : item.number);
    await screen(page, ctx, 'Pending collection list', target);
    return target;
  }

  function exactLiquidation(id) {
    return new RegExp('Liquidación #' + id + '(?!\\d)');
  }

  async function payments(page, ctx, secondary) {
    const item = ctx.liquidation;
    const target = await collectionList(page, ctx, item);
    const cells = target.locator('td');
    const amount = cents(await cells.nth(next ? 2 : 3).innerText());
    const paid = cents(await cells.nth(next ? 3 : 4).innerText());
    const part = paid + (secondary ? 1 : 1000);
    safeAssert(part < amount, 'The tagged collection cannot accept the requested partial payment');
    const paidField = next ? field(page, /Monto total pagado/) : field(page, 'Total pagado después de este pago');
    const submit = action(page, next ? 'Guardar' : 'Guardar pago');
    const openPay = async () => {
      if (!next) {
        await click(ctx, 'Open matching collection', action(target, 'Abrir', 'link'));
        await screen(page, ctx, 'Collection detail', action(page, 'Registrar pago', 'link'));
      }
      await click(ctx, 'Open payment form', control(next ? target : page, 'Registrar pago'));
      await screen(page, ctx, 'Payment form', paidField);
    };
    await openPay();
    // S3 errors: values outside 0..monto and three decimal places.
    if (!secondary) {
      for (const invalid of [money(amount + 1), '-1.00', '1.001']) {
        await fill(ctx, paidField, invalid);
        await click(ctx, 'Check invalid cumulative payment', submit);
        if (next) safeAssert(await paidField.evaluate(input => !input.validity.valid), 'Invalid payment was accepted by the form');
        else await visible(errors(page).or(labelText(page, /Introduce un importe válido/)).first(), 'Invalid payment was not refused');
      }
    }
    await fill(ctx, paidField, money(part));
    await click(ctx, 'Save partial payment', submit, true, async () => {
      await paidField.waitFor({ state: 'hidden' });
      const paidValue = next ? cells.nth(3) : page.locator('.detail-fact').filter({ has: labelText(page, 'Pagado') });
      await visible(paidValue.filter({ hasText: money(part) }).first(), 'Partial payment was not reflected');
      await visible(next ? target.getByText('Pendiente', { exact: true }) : state(page, 'Pendiente'), 'Collection is no longer pending after partial payment');
      await screen(page, ctx, next ? 'Pending collection list' : 'Collection detail');
    });
    if (!secondary) {
      if (next) await openPay();
      else {
        await click(ctx, 'Reopen payment form', control(page, 'Registrar pago'));
        await screen(page, ctx, 'Payment form', paidField);
      }
      await fill(ctx, paidField, money(amount));
      await click(ctx, 'Collect remaining balance', submit);
      if (next) {
        await select(ctx, page.getByRole('combobox'), 'COBRADO');
        await visible(target.getByText('Cobrado', { exact: true }), 'Final payment did not collect the balance');
      } else await visible(state(page, 'Cobrado'), 'Final payment did not collect the balance');
      await screen(page, ctx, 'Collected balance');
    }
  }

  async function download(page, ctx, expected, measured) {
    const ready = page.waitForEvent('download');
    // Mark the rejection as handled if the click itself fails.
    ready.catch(() => {});
    await click(ctx, 'Download PDF', control(page, 'Descargar PDF'), measured, async () => {
      const file = await ready;
      safeAssert(file.suggestedFilename() === expected, 'Unexpected PDF filename');
      const hash = createHash('sha256');
      const stream = await file.createReadStream();
      let prefix = Buffer.alloc(0);
      let size = 0;
      for await (const chunk of stream) {
        if (prefix.length < 5) prefix = Buffer.concat([prefix, chunk]).subarray(0, 5);
        hash.update(chunk);
        size += chunk.length;
      }
      safeAssert(prefix.toString() === '%PDF-', 'Download is not a PDF');
      (ctx.pdfs ??= []).push({ file: expected, bytes: size, sha256: hash.digest('hex') });
      await file.delete();
    });
  }

  async function verifyProtectedPdfs(page, ctx) {
    const isolated = await page.context().browser().newContext();
    try {
      for (const record of [ctx.guide, ctx.liquidation]) {
        const path = (next ? '/api' : '') + record.path + '/pdf';
        const result = await isolated.request.get(ctx.origin + path, { maxRedirects: 0, timeout: 10000 });
        const status = result.status();
        const login = result.headers().location;
        const redirectedToLogin = [302, 303, 307, 308].includes(status) && login &&
          new URL(login, ctx.origin).pathname === '/login';
        safeAssert([401, 403, 404].includes(status) || redirectedToLogin, 'PDF was accessible without authentication');
      }
    } finally {
      await isolated.close();
    }
  }

  async function printPdf(page, ctx, path) {
    if (!next) return;
    const ready = page.waitForResponse(response => new URL(response.url()).pathname === '/api' + path + '/pdf');
    ready.catch(() => {});
    await click(ctx, 'Open PDF print action', action(page, 'Imprimir'));
    safeAssert((await ready).ok(), 'Print action could not fetch the PDF');
  }

  async function operatorInventory(page, ctx) {
    await visible(labelText(page, 'Operador').first(), 'Sign in with an OPERADOR account for the role check');
    await inventory(page, ctx);
    if (!next) {
      safeAssert(await inventoryOpen(page).count() === 0, 'Manual movement creation is offered to OPERADOR');
      safeAssert(await action(page, 'Editar', 'link').count() === 0, 'Manual movement editing is offered to OPERADOR');
      const response = await page.goto(page.url().replace(/\/$/, '') + '/movimientos/nuevo');
      safeAssert(response?.status() === 403, 'Manual movement form was accessible to OPERADOR');
      await screen(page, ctx, 'Operator movement access refusal', heading(page, 'Acceso restringido'));
      return;
    }

    // The pinned Next UI shows this control. Check that the backend refuses its normal submission.
    await click(ctx, 'Open operator movement form', inventoryOpen(page));
    await screen(page, ctx, 'Operator movement form', field(page, /Cantidad/));
    await fill(ctx, field(page, /Cantidad/), 1);
    await fill(ctx, field(page, 'Observación'), ctx.tag);
    const refusal = page.waitForResponse(response =>
      new URL(response.url()).pathname === '/api/inventario/movimientos' && response.request().method() === 'POST');
    refusal.catch(() => {});
    await click(ctx, 'Submit operator movement', action(page, 'Guardar'));
    safeAssert((await refusal).status() === 403, 'Manual movement submission was accepted for OPERADOR');
    await screen(page, ctx, 'Operator movement access refusal', page.locator('.error-banner'));
  }

  async function operatorDashboard(page, ctx) {
    await visible(labelText(page, 'Operador').first(), 'Sign in with an OPERADOR account for the role check');
    const denied = next ? page.waitForResponse(response => new URL(response.url()).pathname.startsWith('/api/reportes/') &&
      response.status() === 403) : undefined;
    denied?.catch(() => {});
    const response = await page.goto(ctx.origin + routes[framework].dashboard);
    if (next) {
      await screen(page, ctx, 'Operator dashboard shell', heading(page, 'Dashboard de cobranza'));
      await denied;
    } else {
      safeAssert(response?.status() === 403, 'Dashboard was accessible to OPERADOR');
      await screen(page, ctx, 'Operator dashboard access refusal', heading(page, 'Acceso restringido'));
    }
  }

  const flows = {
    async S1(page, ctx) {
      await createGuide(page, ctx, true);
      await movement(page, ctx, seed.products[0], /Salida guía|Entrega a agencia/i, /\b10(?:\.00)?\b/, seed.agency);
      await movement(page, ctx, seed.products[1], /Salida guía|Entrega a agencia/i, /\b5(?:\.00)?\b/, seed.agency);
      await openGuide(page, ctx);
      // S1.4: edit the first quantity and add P3. Existing rows are retained in the form.
      await click(ctx, 'Edit guide', control(page, 'Editar'));
      await screen(page, ctx, 'Edit guide', guideInput(page));
      const ids = () => page.locator('input[name="detalle_guia_id"]').evaluateAll(fields => fields.map(input => input.value));
      const previous = next ? ctx.guide.lines : await ids();
      safeAssert(previous?.length === 2 && previous.every(id => /^\d+$/.test(id)), 'Original guide line IDs were unavailable');
      await fill(ctx, lineQty(line(page, 0)), 8);
      await click(ctx, 'Add third product', lineAdd(page));
      await setGuideLine(page, ctx, 2, 2, 25, true);
      const updated = next ? apiMutation(page, 'PUT', ctx.guide.path) : undefined;
      await click(ctx, 'Save guide edits', action(page, 'Guardar cambios'), false, () => guideDetail(page, ctx, ctx.guide.number, [8, 5, 2]));
      if (updated) {
        const current = await lineIds(await updated);
        safeAssert(previous.every(id => current.includes(id)), 'Guide editing changed an existing line ID');
      }
      // S1.5: annul and reactivate, then inspect the return and dispatch in the kardex.
      await transition(page, ctx, 'Anular', 'guía', () => screen(page, ctx, 'Annulled guide', state(page, 'Anulada')));
      await transition(page, ctx, 'Reactivar', 'guía', () => screen(page, ctx, 'Reactivated guide', state(page, 'En venta')));
      await movement(page, ctx, seed.products[0], /Devolución|Ingreso|Stock recibido/i, /\b8(?:\.00)?\b/, 'Guía anulada');
      await movement(page, ctx, seed.products[0], /Salida guía|Entrega a agencia/i, /\b8(?:\.00)?\b/, 'Guía reactivada');
      // S1.6: an existing seed number fails and the UI keeps the draft.
      await openGuide(page, ctx);
      await click(ctx, 'Reopen guide editor', control(page, 'Editar'));
      await screen(page, ctx, 'Edit guide', guideInput(page));
      if (!next) {
        const current = await ids();
        safeAssert(previous.every(id => current.includes(id)), 'Guide editing changed an existing line ID');
      }
      await fill(ctx, guideInput(page), 'G000011');
      await click(ctx, 'Check duplicate guide number', action(page, 'Guardar cambios'));
      await visible(errors(page).filter({ hasText: /ya existe.*G000011/i }), 'Duplicate guide number was not refused');
      await valueIs(guideInput(page), 'G000011');
      await valueIs(lineQty(await lineOf(page, seed.products[0])), 8);
      await screen(page, ctx, 'Duplicate guide number validation');
      await visit(page, ctx, 'Guías');
      if (!next) {
        await fill(ctx, field(page, 'Buscar por código o nombre'), 'G000009');
        await click(ctx, 'Find partially liquidated guide', action(page, 'Buscar'));
      }
      await click(ctx, 'Open partially liquidated guide', action(row(page, 'G000009'), next ? 'Ver' : 'Abrir', 'link'));
      await screen(page, ctx, 'Partially liquidated guide', state(page, 'Parcialmente liquidada'));
      safeAssert(await stateControl(page, 'Anular').count() === 0, 'Annul is offered on a partially liquidated guide');
      return ctx.interaction;
    },
    async S2(page, ctx) {
      await createLiquidation(page, ctx, { validate: true, measured: true });
      const guide = ctx.guide;
      await openGuide(page, ctx, guide);
      await visible(state(page, 'Liquidada'), 'Guide has not been liquidated');
      safeAssert(await stateControl(page, 'Anular').count() === 0, 'Annul is offered on a liquidated guide');
      safeAssert(await action(page, 'Liquidar', 'link').count() === 0, 'A fully liquidated guide offers another liquidation');
      await movement(page, ctx, seed.products[0], /Devolución/i, /\b3(?:\.00)?\b/, seed.agency);
      await openLiquidation(page, ctx);
      // S2.4: annul, check both statuses, then check the guide and unlocked lines.
      await transition(page, ctx, 'Anular', 'liquidación', async () => {
        await visible(state(page, 'Anulada'), 'Liquidation did not transition to Anulada');
        const collection = next ? page.locator('.stat-card').filter({ has: labelText(page, 'Cobranza') }) : page.getByRole('region', { name: 'Cobranza' });
        await visible(collection.getByText('Anulada', { exact: true }), 'Collection did not transition to Anulada');
        await screen(page, ctx, 'Annulled liquidation');
      });
      await movement(page, ctx, seed.products[0], /Ingreso|Stock recibido/i, /\b7(?:\.00)?\b/, 'Liquidación anulada');
      await openGuide(page, ctx);
      await visible(state(page, 'Pendiente de liquidación'), 'Guide state was not recalculated after annulment');
      await click(ctx, 'Inspect unlocked lines', action(page, 'Liquidar', 'link'));
      await screen(page, ctx, 'Unlocked liquidation form', field(page, /Guía a liquidar/));
      await visible(labelText(page, seed.products[0]).first(), 'The first line is still locked');
      await visible(labelText(page, seed.products[1]).first(), 'The second line is still locked');
      return ctx.interaction;
    },
    async S3(page, ctx) {
      await payments(page, ctx, false);
      return ctx.interaction;
    },
    async S4(page, ctx) {
      if (ctx.role === 'operator') return operatorInventory(page, ctx);
      await movement(page, ctx, seed.products[0], /Salida guía|Entrega a agencia/i, /\b10(?:\.00)?\b/, seed.agency);
      await movement(page, ctx, seed.products[0], /Devolución/i, /\b3(?:\.00)?\b/, seed.agency);
      const initialStock = await inventory(page, ctx);
      const editLinks = page.getByRole('list', { name: 'Movimientos de inventario editables' }).getByRole('link', { name: 'Editar' });
      const previousLinks = next ? [] : await editLinks.evaluateAll(links => links.map(link => link.getAttribute('href')));
      await click(ctx, 'Open manual movement form', inventoryOpen(page));
      const quantity = field(page, /Cantidad/);
      const submit = action(page, next ? 'Guardar' : 'Guardar movimiento');
      await screen(page, ctx, 'New manual movement', quantity);
      await select(ctx, field(page, /Tipo de movimiento/), 'INGRESO');
      await fill(ctx, quantity, 50);
      await fill(ctx, field(page, next ? 'Observación' : 'Notas'), ctx.tag);
      await click(ctx, 'Save 50-unit receipt', submit, true, () => screen(page, ctx, 'Product movements', inventoryOpen(page)));
      const entry = next ? row(page, ctx.tag) : page.getByRole('list', { name: 'Entradas del registro' }).getByRole('listitem').filter({ hasText: ctx.tag });
      await visible(entry.filter({ hasText: /(?<![\d.])\+?50(?:\.00)?(?![\d.])/ }).first(), 'New 50-unit receipt is missing');
      safeAssert(await inventory(page, ctx) === initialStock + 50, 'Stock did not increase by 50');
      const currentLinks = next ? [] : await editLinks.evaluateAll(links => links.map(link => link.getAttribute('href')));
      const added = currentLinks.filter(href => !previousLinks.includes(href));
      safeAssert(next || (added.length === 1 && /^\/inventario\/\d+\/movimientos\/\d+\/editar$/.test(added[0])), 'Tagged movement link could not be identified');
      const edit = next ? control(entry, 'Editar') : editLinks.and(page.locator('a[href="' + added[0] + '"]'));
      await click(ctx, 'Edit tagged movement', edit);
      await screen(page, ctx, 'Edit manual movement', quantity);
      await valueIs(quantity, 50);
      // A label that wraps a prefilled control includes its value in the accessible name, so match the prefix.
      await valueIs(field(page, next ? /^Observación/ : 'Notas'), ctx.tag);
      await fill(ctx, quantity, 40);
      await click(ctx, 'Save 40-unit receipt', submit);
      await visible(entry.filter({ hasText: /(?<![\d.])\+?40(?:\.00)?(?![\d.])/ }).first(), 'Edited 40-unit receipt is missing');
      await screen(page, ctx, 'Product movements');
      safeAssert(await inventory(page, ctx) === initialStock + 40, 'Stock did not reflect the edited receipt');
      return ctx.interaction;
    },
    async S5(page, ctx) {
      if (ctx.role === 'operator') return operatorDashboard(page, ctx);
      await visit(page, ctx, 'dashboard', heading(page, 'Dashboard de cobranza'));
      const kpis = Object.create(null);
      for (const label of ['Estimado 50% total', 'Deuda por cobrar', 'Guías vencidas (30 días)', 'Estimado 50% guías vencidas']) {
        const fact = page.locator(next ? '.stat-card' : '.report-kpis .detail-fact').filter({ has: labelText(page, label) });
        const value = fact.locator('strong');
        await visible(value, 'Dashboard KPI is missing');
        kpis[label] = label.startsWith('Guías vencidas') ? Number(await value.innerText()) : cents(await value.innerText());
        safeAssert(Number.isFinite(kpis[label]), 'Dashboard KPI is not numeric');
      }
      const panels = Object.create(null);
      for (const label of ['Estimado 50% por mes', 'Estimado por estado de guía', 'Estimado por agencia', 'Top 10 agencias con más deuda']) {
        const panel = page.locator(next ? '.card' : '.report-panels section').filter({ has: heading(page, label) });
        await visible(panel, 'Dashboard panel is missing');
        const text = await panel.innerText();
        safeAssert(text.trim() !== label, 'Dashboard panel has no rendered values or empty message');
        panels[label] = text;
      }
      ctx.dashboard = { kpis, panels };
      await screen(page, ctx, 'Collection dashboard with data');
    },
    async S6(page, ctx) {
      await openGuide(page, ctx);
      await download(page, ctx, 'guia-' + ctx.guide.number + '.pdf', true);
      await printPdf(page, ctx, ctx.guide.path);
      await openLiquidation(page, ctx);
      await download(page, ctx, 'liquidacion-' + ctx.liquidation.id + '.pdf', false);
      await printPdf(page, ctx, ctx.liquidation.path);
      await verifyProtectedPdfs(page, ctx);
      return ctx.interaction;
    },
    B1: (page, ctx) => loginUI(page, framework, ctx),
    async B2(page, ctx) {
      await visit(page, ctx, 'Agencias');
      await visible(row(page, seed.agency), 'Seeded agency row is missing');
    },
    async B3(page, ctx) {
      await visit(page, ctx, 'Agencias');
      await click(ctx, 'Open agency form', control(page, /Nueva agencia$/));
      const input = field(page, next ? /Nombre \*/ : 'Nombre de la agencia');
      await screen(page, ctx, 'New agency', input);
      const name = 'Agencia ' + ctx.tag;
      await fill(ctx, input, name);
      await click(ctx, 'Save agency', action(page, next ? 'Guardar' : 'Guardar cambios'), true, async () => {
        if (next) {
          await screen(page, ctx, 'Agencies after creation', heading(page, 'Agencias'));
        } else await screen(page, ctx, 'Agency detail', heading(page, name));
      });
      if (next) {
        await fill(ctx, page.getByPlaceholder('Buscar por nombre'), name);
        await click(ctx, 'Find tagged agency', action(page, 'Buscar'));
        await visible(row(page, name), 'Tagged agency was not found');
      }
      return ctx.interaction;
    },
    async B4(page, ctx) {
      await visit(page, ctx, 'Productos');
      await visible(row(page, seed.products[0]), 'Seeded product row is missing');
    },
    async B5(page, ctx) {
      await visit(page, ctx, 'Guías');
      if (!next) {
        await fill(ctx, field(page, 'Buscar por código o nombre'), 'G000011');
        await click(ctx, 'Locate seeded guide', action(page, 'Buscar'));
      }
      await click(ctx, 'Open seeded guide', action(row(page, 'G000011'), next ? 'Ver' : 'Abrir', 'link'), true,
        () => screen(page, ctx, 'Guide detail', guideReady(page)));
      return ctx.interaction;
    },
    async B6(page, ctx) {
      await createGuide(page, ctx, true);
      return ctx.interaction;
    },
    async B7(page, ctx) {
      await visit(page, ctx, 'Liquidaciones');
      if (!next) {
        await fill(ctx, field(page, 'Buscar por código o nombre'), 'G000006');
        await click(ctx, 'Locate seeded liquidation', action(page, 'Buscar'));
      }
      const first = next ? action(page.getByRole('table'), 'Ver', 'link').last() :
        action(row(page, 'G000006'), 'Abrir', 'link').first();
      await click(ctx, 'Open seeded liquidation', first, true, () => screen(page, ctx, 'Liquidation detail', heading(page, 'Detalle')));
      return ctx.interaction;
    },
    async B8(page, ctx) {
      await payments(page, ctx, true);
      return ctx.interaction;
    },
    async B9(page, ctx) {
      await inventory(page, ctx, seed.products[0], true);
      return ctx.interaction;
    },
    async B10(page, ctx) {
      await visit(page, ctx, 'Usuarios');
      await visible(page.locator('tbody td').filter({ hasText: /Administrador|ADMIN/ }).first(), 'Administrative user list is empty');
    },
  };

  async function prepare(page, ctx, id) {
    if (ctx.role === 'operator' || !['S2', 'S3', 'S4', 'S6', 'B8'].includes(id)) return;
    await createGuide(page, ctx);
    if (id !== 'S2') await createLiquidation(page, ctx);
  }

  return { flows, prepare };
}
