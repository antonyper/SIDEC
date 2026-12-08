import { randomBytes } from 'node:crypto';
import { localizeConfirmation, localizeError, localizeFlowText } from './translations.mjs';

const editStates = ['EN_VENTA', 'PENDIENTE_LIQUIDACION', 'PARCIALMENTE_LIQUIDADA', 'LIQUIDADA'];
const formActions = ['guide.update', 'guide.add-edit-line', 'guide.find-edit-products',
  'guide.edit-line', 'guide.remove-edit-line', 'liquidation.create', 'liquidation.line',
  'liquidation.remove-line', 'flow.line-next', 'flow.line-previous', 'flow.cancel'];
const confirmations = {
  'guide.annul': ['Annul guide', 'The delivered products return to warehouse stock. You can reactivate the guide if this was a mistake.'],
  'guide.reactivate': ['Reactivate guide', 'The guide returns to In sale and the returned products leave stock again.'],
  'liquidation.annul': ['Annul liquidation', 'The associated collection will also be annulled. This action cannot be undone.'],
};
const detailActions = {
  edit: ['guide.edit', 'Edit'],
  liquidate: ['liquidation.start', 'Liquidate'],
  annul: ['guide.annul-request', 'Annul'],
  reactivate: ['guide.reactivate-request', 'Reactivate'],
  annulLiquidation: ['liquidation.annul-request', 'Annul'],
  pdf: ['record.download', 'Download PDF'],
};
const pageSize = 20;
const reportTargets = {
  'resumen-guias': ['report-resumen-guias', 'Guide summary'],
  'resumen-periodo': ['report-resumen-periodo', 'Period summary'],
  'cobranzas-por-periodo': ['report-cobranzas-por-periodo', 'Collections by period'],
  'guias-pendientes': ['report-guias-pendientes', 'Pending guides'],
  'guias-pendientes-liquidacion': ['report-guias-pendientes-liquidacion', 'Guides pending liquidation'],
  'desempeno-agencias': ['report-desempeno-agencias', 'Agency performance'],
  'deuda-pendiente': ['report-deuda-pendiente', 'Outstanding debt'],
  'por-producto': ['report-por-producto', 'Report by product'],
  agencias: ['report-agencias', 'Agency report'],
  'kardex-inventario': ['report-kardex-inventario', 'Inventory kardex'],
  'ranking-agencias-venta': ['report-ranking-agencias-venta', 'Agency sales ranking'],
  'guias-por-vencer': ['report-guias-por-vencer', 'Guides nearing due date'],
  distribucion: ['report-distribucion', 'Distribution'],
  'detalle-por-agencia': ['report-detalle-por-agencia', 'Detail by agency'],
  'top-agencias-productos': ['report-top-agencias-productos', 'Top agencies by product variety'],
};
const option = (key, text) => ({ key, text });
const text = (value) => ({ text: value });
const items = (values) => ({ items: values });
const value = (value) => ({ value });
const uid = () => randomBytes(10).toString('hex');
const reject = (code, message, recovery = 'none') => ({ ok: false, code, message, recovery });

// Each key is issued to one session and one rendered action or form. These bounded maps support
// multiple open tabs. A navigation's pending load is never the authority for an event target.
function remember(session, entry) {
  session.flowRefs ??= new Map();
  if (session.flowRefs.size >= 128) session.flowRefs.delete(session.flowRefs.keys().next().value);
  const key = uid();
  session.flowRefs.set(key, entry);
  return key;
}

const translate = (session, message) => localizeError(message, session.lang);
const result = (event, zones, navigate) => ({
  ok: true, fromVersion: event.stateVersion, stateVersion: event.stateVersion + 1, replayed: false,
  ops: Object.entries(zones).map(([zoneId, state]) => ({ op: 'set', zoneId, state })),
  ...(navigate ? { navigate } : {}),
});

export function recordFlowZones(state, session, money) {
  const zones = Object.fromEntries(Object.keys(detailActions).map((key) => ['flow-' + key.toLowerCase(), items([])]));
  const target = state['record.target'];
  if (target) {
    const actions = ['pdf'];
    if (target.kind === 'guides') {
      if (target.status === 'ANULADA') actions.push('reactivate');
      else actions.push('edit');
      if (editStates.slice(0, 3).includes(target.status)) actions.push('liquidate');
      if (editStates.slice(0, 2).includes(target.status)) actions.push('annul');
    } else if (target.status === 'LIQUIDADO') actions.push('annulLiquidation');
    for (const action of actions) {
      const [event, label] = detailActions[action];
      const key = remember(session, { event, target, title: state['record.title'] });
      zones['flow-' + action.toLowerCase()] = items([{ key, text: translate(session, label) }]);
    }
  }
  const summary = state['record.summary'];
  // Text slots follow the catalog-detail template order: status, amount, paid label, paid, pending label, pending.
  zones['collection-summary'] = items(summary ? [{ key: 'collection', text: [
    translate(session, summary.status), money(summary.amount),
    translate(session, summary.pending > 0 ? 'On account' : 'Paid'), money(summary.paid),
    translate(session, summary.pending > 0 ? 'Outstanding balance' : 'Outstanding'), money(summary.pending),
  ] }] : []);
  const liquidation = target?.kind === 'liquidations';
  zones.items = items(liquidation ? [] : state['record.items'].map((row) => ({
    key: row.id, text: [row.label, row.detail],
  })));
  zones['liquidation-lines'] = items(liquidation ? state['record.items'].map((row) => ({
    key: row.id, text: [translate(session, row.label), row.price === null ? '—' : money(row.price),
      row.agencyPrice === null ? '—' : money(Math.round(Number(row.agencyPrice.toFixed(2)) * 100)),
      String(row.delivered), String(row.sold), String(row.returned),
      row.soldRate === null ? '—' : row.soldRate.toFixed(0) + '%', money(row.amount)],
  })) : []);
  zones.title = text(target ? localizeFlowText(state['record.title'], session.lang) : state['record.title']);
  return zones;
}

const plain = (str, max) => typeof str === 'string' && str.length <= max;
const decimal = (str) => plain(str, 11) && /^\d{1,8}(?:\.\d{1,2})?$/.test(str);
const percentage = (str) => decimal(str) && Number(str) <= 100;
const calculateUnit = (price, rate) => (Number(price) * Number(rate) / 100).toFixed(2);
const amountInCents = (str) => Math.round(Number(str) * 100);

const linePageSize = 30;
const pageLines = (draft) => draft.lines.slice(draft.linePage * linePageSize, (draft.linePage + 1) * linePageSize);

function linePager(draft) {
  const total = Math.ceil((draft?.lines.length ?? 0) / linePageSize);
  const page = draft?.linePage ?? 0;
  return {
    'line-page': text(total > 1 ? `${page + 1} / ${total}` : ''),
    'line-previous': items(total > 1 ? [{ key: draft.key, disabled: page === 0 }] : []),
    'line-next': items(total > 1 ? [{ key: draft.key, disabled: page + 1 >= total }] : []),
  };
}

function readRows(input, draft, liquidation) {
  const existing = new Map(pageLines(draft).filter((line) => !line.locked).map((line) => [line.key, line]));
  if (!Array.isArray(input) || input.length !== existing.size) return null;
  const rows = [];
  for (const row of input) {
    if (!Array.isArray(row) || row.length !== (liquidation ? 4 : 5) ||
        !row.every((field) => plain(field, 32)) || !existing.has(row[0])) return null;
    const original = existing.get(row[0]);
    existing.delete(row[0]);
    if (liquidation) {
      const [, returned, rate, unit] = row;
      rows.push({ ...original, returned, rate,
        unit: rate !== original.rate && percentage(rate) ? calculateUnit(original.price, rate) : unit });
    } else {
      const [, product, qty, price, rate] = row;
      if (product !== '0' && !draft.products.has(product)) return null;
      rows.push({ ...original, product, qty, rate, name: draft.products.get(product)?.label,
        price: product !== original.product && product !== '0' ? draft.products.get(product).price : price });
    }
  }
  return rows;
}

function renderEdit(draft, session) {
  const lineValue = (line) => Number(line.qty) * Number(line.price) * Number(line.rate) / 100;
  const formatted = (number) => Number.isFinite(number) ? number.toFixed(2) : '—';
  return {
    title: text(localizeFlowText('Edit guide ' + draft.originalNumber, session.lang)),
    number: value(draft.number), date: value(draft.date), notes: value(draft.notes),
    productquery: value(draft.query),
    agency: { items: draft.agencies.map((entry) => option(entry.key, entry.label)), value: draft.agency },
    status: { items: editStates.map((key) => option(key.toLowerCase(), translate(session, key))),
      value: draft.status.toLowerCase() },
    'locked-lines': items(pageLines(draft).filter((line) => line.locked).map((line) => ({
      key: line.key, text: [line.name, line.qty, line.price, line.rate + '%', formatted(lineValue(line))],
    }))),
    lines: items(pageLines(draft).filter((line) => !line.locked).map((line) => ({
      key: line.key, values: [line.product, line.qty, line.price, line.rate],
      text: [formatted(Number(line.qty) * Number(line.price)), calculateUnit(line.price, line.rate),
        formatted(lineValue(line))],
    }))),
    total: text(formatted(draft.lines.reduce((sum, line) => sum + (lineValue(line) || 0), 0))),
    commands: items([{ key: draft.key, disabled: false }]), ...linePager(draft),
  };
}

function productOptions(draft, session) {
  const selected = pageLines(draft).filter((line) => !line.locked && line.product !== '0').map((line) =>
    ({ key: line.product, label: line.name, price: draft.catalog.get(line.product)?.price ?? line.price }));
  const available = new Map([...selected, ...draft.catalog.values()].map((p) => [p.key, p]));
  draft.products = new Map([...available].slice(0, 120));
  return [option('0', translate(session, 'Select…')),
    ...[...draft.products.values()].map((product) => option(product.key, product.label))];
}

function renderLiquidation(draft, session, money) {
  const lines = draft?.lines ?? [];
  const soldQuantity = (line) => Math.max(line.qty - Number(line.returned || 0), 0);
  const sum = lines.reduce((total, line) => total + (soldQuantity(line) * amountInCents(line.unit) || 0), 0);
  const rows = (draft ? pageLines(draft) : []).map((line) => {
    const sold = soldQuantity(line);
    const subtotal = sold * amountInCents(line.unit);
    return { key: line.key, values: [line.returned, line.rate, line.unit],
      text: [line.name, String(line.qty), String(sold),
        line.qty ? (sold / line.qty * 100).toFixed(0) + '%' : '—',
        money(amountInCents(line.price)), money(subtotal || 0)] };
  });
  return {
    guide: text(draft ? localizeFlowText('Guide ' + draft.number, session.lang) : ''),
    'agency-name': text(draft?.agency ?? ''),
    date: { value: draft?.date ?? '' }, notes: { value: draft?.notes ?? '', disabled: !draft },
    paid: { value: draft?.paid ?? '', disabled: !draft }, lines: items(rows), total: text(money(sum)),
    'line-notice': text(draft && !lines.length ? translate(session, 'No products remain. Add at least one to continue.') : ''),
    commands: items(draft ? [{ key: draft.key, disabled: !lines.length, text: translate(session, 'Create liquidation') }] : []),
    ...linePager(draft),
  };
}

export function selectedFlowBindings({ api, storedSession, navigation, formatMoney, accountZones }) {
  const read = (view, session, params = {}) =>
    api('views/' + view + '?' + new URLSearchParams(params), undefined, session.accessToken);
  const openDetail = (session, target) => {
    Object.assign(session, { selectedRecordKind: target.kind, selectedRecord: target.id, recordPage: 1 });
    return 'catalog-detail';
  };
  const isAdmin = (session) => session.roles.includes('admin');
  const loadTarget = async (session, target) => (await read('catalog-detail', session, {
    record_kind: target.kind, record_id: target.id, size: 1,
  })).state['record.target'];

  async function fromDetail(session, event) {
    if (!Object.values(detailActions).some(([name]) => name === event.event)) return null;
    const ref = session.flowRefs?.get(event.param);
    if (ref?.event !== event.event) return reject('FORBIDDEN', 'Record unavailable.');
    try {
      if (event.event === 'guide.edit') {
        await read('guide-edit', session, { record_id: ref.target.id });
        session.editLoadId = ref.target.id;
        return result(event, {}, 'guide-edit');
      }
      if (event.event === 'liquidation.start') {
        await read('liquidation-form', session, { record_id: ref.target.id });
        session.liquidationLoadId = ref.target.id;
        return result(event, {}, 'liquidation-form');
      }
      const target = await loadTarget(session, ref.target);
      if (!target) return reject('FORBIDDEN', 'Record unavailable.');
      if (event.event === 'record.download') {
        if (session.pdfRequest?.expires > Date.now())
          return reject('VALIDATION', 'A PDF download is already starting.');
        session.pdfRequest = { target, expires: Date.now() + 15_000 };
        return result(event, {}, 'record-pdf');
      }
      if (target.version !== ref.target.version)
        return reject('STATE_CONFLICT', 'This record has changed. Refresh and try again.', 'refresh');
      session.confirmationLoad = { target, title: ref.title, event: event.event.replace(/-request$/, '') };
      return result(event, {}, 'record-confirm');
    } catch {
      return reject('FORBIDDEN', 'Record unavailable.');
    }
  }

  async function write(session, event, view, target, inputs, fallback) {
    try {
      const saved = await api('events/' + event.event, {
        eventId: event.eventId, view, param: target.id, stateVersion: target.version, inputs,
      }, session.accessToken);
      if (saved.code === 'STATE_CONFLICT') return reject('STATE_CONFLICT', saved.message, 'refresh');
      if (saved.code === 'EVENT_MISMATCH') return reject('IDEMPOTENCY_MISMATCH', saved.message);
      if (saved.code) return reject(saved.code === 'REFUSED' ? 'FORBIDDEN' : 'VALIDATION', saved.message);
      return result(event, {}, openDetail(session, {
        kind: event.event === 'liquidation.create' ? 'liquidations' : target.kind, id: saved.selectedId,
      }));
    } catch (failure) {
      return failure.status === 401 ? reject('UNAUTHENTICATED', 'Session expired.') : reject('VALIDATION', fallback);
    }
  }

  function newDraft(session, view, response) {
    const draft = { ...response.state, view, revision: Number(response.stateVersion),
      target: { id: response.state.id, kind: 'guides', version: response.stateVersion }, nextLine: 0, linePage: 0, query: '' };
    draft.key = remember(session, draft);
    draft.lines = draft.lines.map((line) => ({ ...line, returned: '0', key: draft.key + '-' + draft.nextLine++ }));
    return draft;
  }

  async function handleForm(view, session, event, liquidation) {
    if (!formActions.includes(event.event)) return reject('VALIDATION', 'Action unavailable.');
    const draft = session.flowRefs?.get(String(event.param).split('-')[0]);
    if (draft?.view !== view) return reject('FORBIDDEN', 'Record unavailable.');
    const rowEvent = ['guide.edit-line', 'guide.remove-edit-line', 'liquidation.line', 'liquidation.remove-line'].includes(event.event);
    if (rowEvent ? !pageLines(draft).some((line) => !line.locked && line.key === event.param) : draft.key !== event.param)
      return reject('FORBIDDEN', 'Line unavailable.');
    const saving = event.event === (liquidation ? 'liquidation.create' : 'guide.update');
    // A retry after a lost reply uses the exact backend request already produced for this event.
    if (saving && draft.lastWrite?.id === event.eventId) {
      if (draft.lastWrite.payload !== JSON.stringify(event.payload))
        return reject('IDEMPOTENCY_MISMATCH', 'Action unavailable.');
      return write(session, event, view, draft.target, draft.lastWrite.inputs, draft.lastWrite.fallback);
    }
    if (event.stateVersion < draft.revision || (!liquidation && event.stateVersion !== draft.revision))
      return reject('STATE_CONFLICT', 'This draft has changed. Refresh and try again.', 'refresh');
    if (event.event === 'flow.cancel')
      return result(event, {}, liquidation ? 'liquidations' : openDetail(session, draft.target));

    const { payload } = event;
    const rows = readRows(payload.lines, draft, liquidation);
    if (!rows) return reject('VALIDATION', 'Check the product lines.');
    if (liquidation) {
      if (rows.some((line) => (line.returned && !/^\d{1,8}$/.test(line.returned)) ||
          (line.rate && !percentage(line.rate)) || (line.unit && !decimal(line.unit))))
        return reject('VALIDATION', 'Check the returns, price, and percentage in every line.');
      if (rows.some((line) => Number(line.returned) > line.qty))
        return reject('VALIDATION', 'Returned quantity cannot exceed the delivered quantity.');
    } else if (rows.some((line) => (line.qty && !/^[1-9]\d{0,7}$/.test(line.qty)) ||
        (line.price && !decimal(line.price)) || (line.rate && !percentage(line.rate)))) {
      return reject('VALIDATION', 'Check the quantity, price, and percentage in every line.');
    }

    const changedLines = new Map(rows.map((line) => [line.key, line]));
    const lines = draft.lines.map((line) => changedLines.get(line.key) ?? line)
      .filter((line) => !event.event.includes('remove-') || line.key !== event.param);

    if (saving) {
      if (!plain(payload.date, 10) || !plain(payload.notes, 500))
        return reject('VALIDATION', 'Check the form fields.');
      let inputs;
      let fallback;
      if (liquidation) {
        if (!plain(payload.paid, 12)) return reject('VALIDATION', 'Enter a valid payment on account.');
        if (!lines.length) return reject('VALIDATION', 'Select at least one product to liquidate.');
        if (lines.some((line) => !decimal(line.unit))) return reject('VALIDATION', 'Enter a valid liquidation price.');
        inputs = { date: payload.date, notes: payload.notes, paid: payload.paid,
          lines: lines.map((line) => ({ detalle_guia_id: Number(line.id),
            cantidad_devuelta: Number(line.returned || 0), precio_a_liquidar: line.unit })) };
        fallback = 'The liquidation could not be created.';
      } else {
        const { number, agency, status } = payload;
        if (!plain(number, 10) || !number.trim()) return reject('VALIDATION', 'Enter a guide number.');
        if (!draft.agencies.some((entry) => entry.key === agency)) return reject('VALIDATION', 'Choose an agency.');
        if (!plain(status, 30) || !editStates.includes(status.toUpperCase()))
          return reject('VALIDATION', 'Invalid guide status.');
        if (!lines.length) return reject('VALIDATION', 'The guide must have at least one product.');
        if (lines.some((line) => line.product === '0' || !line.qty || !line.price || !line.rate))
          return reject('VALIDATION', 'Enter a product, quantity, price, and percentage for every line.');
        inputs = { number, date: payload.date, notes: payload.notes, agency, status: status.toUpperCase(),
          lines: lines.map((line) => ({ detalle_guia_id: line.id ? Number(line.id) : null,
            producto_id: Number(line.product), cantidad: Number(line.qty), precio: line.price,
            porcentaje_cobro: line.rate })) };
        fallback = 'The guide could not be saved.';
      }
      // Keep inputs and refs available for the runtime's retry following transport loss.
      draft.lastWrite = { id: event.eventId, payload: JSON.stringify(payload), inputs, fallback };
      return write(session, event, view, draft.target, inputs, fallback);
    }

    if (event.event === 'guide.find-edit-products') {
      if (!plain(payload.productquery, 80)) return reject('VALIDATION', 'Invalid search.');
      try {
        const response = await read(view, session, { record_id: draft.target.id, query: payload.productquery });
        if (draft.revision > event.stateVersion || response.stateVersion !== draft.target.version)
          return reject('STATE_CONFLICT', 'This record has changed. Refresh and try again.', 'refresh');
        draft.catalog = new Map(response.state.products.map((product) => [product.key, product]));
        draft.query = payload.productquery;
      } catch {
        return reject('FORBIDDEN', 'Guide choices could not be refreshed.');
      }
    }
    const lastPage = Math.max(0, Math.ceil(lines.length / linePageSize) - 1);
    if (event.event === 'flow.line-next') draft.linePage = Math.min(draft.linePage + 1, lastPage);
    else if (event.event === 'flow.line-previous') draft.linePage = Math.max(draft.linePage - 1, 0);
    else draft.linePage = Math.min(draft.linePage, lastPage);
    if (event.event === 'guide.add-edit-line') {
      lines.push({ key: draft.key + '-' + draft.nextLine++, product: '0', qty: '1', price: '', rate: '' });
      draft.linePage = Math.floor((lines.length - 1) / linePageSize);
    }
    draft.lines = lines;
    const options = liquidation ? undefined : productOptions(draft, session);
    draft.revision = event.stateVersion + 1;
    const zones = liquidation
      ? renderLiquidation(draft, session, (n) => formatMoney(n, session.lang))
      : renderEdit(draft, session);
    // Update only the line projection and derived values. Typed header fields stay in the browser.
    return result(event, {
      lines: { ...zones.lines, ...(options ? { options } : {}) }, total: zones.total,
      'line-page': zones['line-page'], 'line-next': zones['line-next'], 'line-previous': zones['line-previous'],
      ...(liquidation ? { 'line-notice': zones['line-notice'], commands: zones.commands }
        : { 'locked-lines': zones['locked-lines'] }),
    });
  }

  function form(view, liquidation) {
    return {
      viewId: view,
      async load(resolved) {
        const session = storedSession(resolved.id);
        const id = liquidation ? session.liquidationLoadId : session.editLoadId;
        const format = (n) => formatMoney(n, session.lang);
        if (liquidation) {
          const choices = await loadChoices(session);
          const response = id ? await read(view, session, { record_id: id }).catch((error) => {
            if (error.status !== 404) throw error;
            return null;
          }) : null;
          const draft = response ? newDraft(session, view, response) : null;
          return { stateVersion: draft?.revision ?? 0, zones: { ...accountZones(session),
            ...choices.zones, ...renderLiquidation(draft, session, format),
            ...(!draft ? { date: value(choices.date) } : {}) } };
        }
        const draft = newDraft(session, view, await read(view, session, { record_id: id }));
        draft.originalNumber = draft.number;
        draft.catalog = new Map(draft.products.map((product) => [product.key, product]));
        return { stateVersion: draft.revision, fill: { lines: { options: productOptions(draft, session) } },
          zones: { ...accountZones(session), ...renderEdit(draft, session) } };
      },
      async handleEvent(resolved, event) {
        const session = storedSession(resolved.id);
        if (!session?.userId) return reject('UNAUTHENTICATED', 'Session expired.');
        const route = await navigation(session, event);
        if (route) return route;
        if (liquidation && event.event === 'liquidation.choose-guide') {
          const ref = session.flowRefs?.get(event.param);
          if (ref?.event !== event.event) return reject('FORBIDDEN', 'Guide unavailable.');
          try {
            const response = await read(view, session, { record_id: ref.id });
            const draft = newDraft(session, view, response);
            draft.revision = event.stateVersion + 1;
            for (const [name, max] of [['date', 10], ['notes', 500], ['paid', 11]]) {
              if (event.payload[name] && plain(event.payload[name], max))
                draft[name] = event.payload[name];
            }
            session.liquidationLoadId = ref.id;
            return result(event, renderLiquidation(draft, session, (n) => formatMoney(n, session.lang)));
          } catch { return reject('FORBIDDEN', 'The selected guide could not be loaded.'); }
        }
        if (liquidation && ['liquidation.search', 'liquidation.next', 'liquidation.previous'].includes(event.event)) {
          const prior = session.liquidationPicker;
          if (event.event === 'liquidation.search') {
            if (!plain(event.payload.query, 80)) return reject('VALIDATION', 'Invalid search.');
            session.liquidationPicker = { query: event.payload.query, page: 1 };
          } else {
            const next = event.event.endsWith('.next');
            session.liquidationPicker = { ...prior, page: Math.max(1, prior.page + (next ? 1 : -1)) };
          }
          const { zones } = await loadChoices(session);
          if (!zones.choices.items.length && session.liquidationPicker.page > 1) {
            session.liquidationPicker = prior;
            return reject('VALIDATION', 'No more records.');
          }
          return result(event, zones);
        }
        return handleForm(view, session, event, liquidation);
      },
    };
  }

  async function loadChoices(session) {
    const { query, page } = session.liquidationPicker ??= { query: '', page: 1 };
    const { state } = await read('liquidation-form', session, { query, page, size: pageSize });
    return { date: state.date, zones: { query: value(query), page: text(String(page)),
      choices: items(state.choices.map((guide) =>
        ({ key: remember(session, { event: 'liquidation.choose-guide', id: Number(guide.id) }),
          text: [guide.label, guide.agency, translate(session, 'Select guide')] }))),
      previous: { disabled: page <= 1 }, next: { disabled: page * pageSize >= state.total },
    } };
  }

  function readBatchRows(input, draft) {
    const existing = new Map(pageLines(draft).map((line) => [line.key, line]));
    if (!Array.isArray(input) || input.length !== existing.size) return null;
    const rows = [];
    for (const row of input) {
      if (!Array.isArray(row) || row.length !== 2 || !row.every((field) => plain(field, 32)) || !existing.has(row[0]))
        return null;
      const original = existing.get(row[0]);
      existing.delete(row[0]);
      rows.push({ ...original, returned: row[1] });
    }
    return rows;
  }

  function renderBatch(draft, session, money) {
    const soldQuantity = (line) => Math.max(line.qty - Number(line.returned || 0), 0);
    const rows = (draft ? pageLines(draft) : []).map((line) => {
      const sold = soldQuantity(line);
      const subtotal = sold * amountInCents(line.unit);
      return { key: line.key, values: [line.returned],
        text: [line.guide, line.name, String(line.qty), money(amountInCents(line.unit)), money(subtotal || 0)] };
    });
    const total = (draft?.lines ?? []).reduce((sum, line) => sum + soldQuantity(line) * amountInCents(line.unit), 0);
    const guideCount = new Set((draft?.lines ?? []).map((line) => line.guideId)).size;
    return {
      agencies: items(draft?.agencies ?? []),
      lines: items(rows), total: text(money(total)), guides: text(String(guideCount)),
      notice: text(draft?.searched && !draft.lines.length
        ? translate(session, 'This agency has no guides pending liquidation.') : ''),
      commands: items(draft && draft.lines.length
        ? [{ key: draft.key, text: translate(session, 'Liquidate all') }] : []),
      ...linePager(draft),
    };
  }

  function newBatchDraft(session, response) {
    const draft = { view: 'liquidation-batch', nextLine: 0, linePage: 0, searched: true,
      agencies: response.state.agencies.map((entry) => option(entry.key, entry.label)) };
    draft.key = remember(session, draft);
    draft.lines = response.state.lines.map((line) => ({ ...line, returned: '0', key: draft.key + '-' + draft.nextLine++ }));
    return draft;
  }

  const liquidationBatch = {
    viewId: 'liquidation-batch',
    async load(resolved) {
      const session = storedSession(resolved.id);
      const response = await read('liquidation-batch', session);
      return { stateVersion: 0, zones: { ...accountZones(session),
        ...renderBatch(null, session, (n) => formatMoney(n, session.lang)),
        agencies: items(response.state.agencies.map((entry) => option(entry.key, entry.label))) } };
    },
    async handleEvent(resolved, event) {
      const session = storedSession(resolved.id);
      if (!session?.userId) return reject('UNAUTHENTICATED', 'Session expired.');
      const route = await navigation(session, event);
      if (route) return route;
      const money = (n) => formatMoney(n, session.lang);
      if (event.event === 'liquidation.batch-search') {
        const agency = event.payload?.agency;
        if (!plain(agency, 10) || !/^[1-9]\d*$/.test(agency)) return reject('VALIDATION', 'Choose an agency.');
        try {
          const response = await read('liquidation-batch', session, { agency_id: agency });
          if (response.code) return reject('FORBIDDEN', 'Agency unavailable.');
          const draft = newBatchDraft(session, response);
          session.batchDraftKey = draft.key;
          return result(event, renderBatch(draft, session, money));
        } catch { return reject('VALIDATION', 'The agency guides could not be loaded.'); }
      }
      const draft = session.flowRefs?.get(session.batchDraftKey);
      if (!draft || draft.view !== 'liquidation-batch') return reject('FORBIDDEN', 'Search an agency first.');
      if (event.event === 'liquidation.batch-remove-guide') {
        const line = draft.lines.find((entry) => entry.key === event.param);
        if (!line) return reject('FORBIDDEN', 'Line unavailable.');
        const rows = readBatchRows(event.payload.lines, draft);
        if (!rows) return reject('VALIDATION', 'Check the returned quantities.');
        const changed = new Map(rows.map((entry) => [entry.key, entry]));
        draft.lines = draft.lines.map((entry) => changed.get(entry.key) ?? entry)
          .filter((entry) => entry.guideId !== line.guideId);
        const lastPage = Math.max(0, Math.ceil(draft.lines.length / linePageSize) - 1);
        draft.linePage = Math.min(draft.linePage, lastPage);
        return result(event, renderBatch(draft, session, money));
      }
      if (['liquidation.batch-line', 'liquidation.batch-next', 'liquidation.batch-previous',
        'liquidation.batch-create'].includes(event.event)) {
        const rows = readBatchRows(event.payload.lines, draft);
        if (!rows) return reject('VALIDATION', 'Check the returned quantities.');
        if (rows.some((line) => line.returned && (!/^\d{1,8}$/.test(line.returned) || Number(line.returned) > line.qty)))
          return reject('VALIDATION', 'Returned quantity cannot exceed the delivered quantity.');
        const changed = new Map(rows.map((line) => [line.key, line]));
        draft.lines = draft.lines.map((line) => changed.get(line.key) ?? line);
        const lastPage = Math.max(0, Math.ceil(draft.lines.length / linePageSize) - 1);
        if (event.event === 'liquidation.batch-next') draft.linePage = Math.min(draft.linePage + 1, lastPage);
        else if (event.event === 'liquidation.batch-previous') draft.linePage = Math.max(draft.linePage - 1, 0);
        else draft.linePage = Math.min(draft.linePage, lastPage);
        if (event.event !== 'liquidation.batch-create') return result(event, renderBatch(draft, session, money));
        if (!draft.lines.length) return reject('VALIDATION', 'No guides to liquidate.');
        if (!plain(event.payload.date, 10) || !plain(event.payload.notes, 500))
          return reject('VALIDATION', 'Check the form fields.');
        try {
          const saved = await api('events/liquidation.batch-create', {
            eventId: event.eventId, view: 'liquidation-batch', param: null, stateVersion: '0',
            inputs: { date: event.payload.date, notes: event.payload.notes,
              lines: draft.lines.map((line) => [line.id, line.returned || '0']) },
          }, session.accessToken);
          if (saved.code) return reject(saved.code === 'REFUSED' ? 'FORBIDDEN' : 'VALIDATION', saved.message);
          const okGuides = new Set(saved.summary.ok.map((entry) => entry.guide));
          draft.lines = draft.lines.filter((line) => !okGuides.has(line.guide));
          draft.linePage = 0;
          const zones = renderBatch(draft, session, money);
          if (saved.summary.ok.length || saved.summary.errors.length) {
            const parts = [];
            if (saved.summary.ok.length) parts.push(translate(session, 'Liquidated') + ' ' + saved.summary.ok.length);
            for (const failed of saved.summary.errors)
              parts.push(failed.guide + ': ' + translate(session, failed.message));
            zones.notice = text(parts.join(' · '));
          }
          return result(event, zones);
        } catch (failure) {
          return failure.status === 401 ? reject('UNAUTHENTICATED', 'Session expired.')
            : reject('VALIDATION', 'The batch could not be processed.');
        }
      }
      return reject('VALIDATION', 'Action unavailable.');
    },
  };

  const confirm = {
    viewId: 'record-confirm',
    async load(resolved) {
      const session = storedSession(resolved.id);
      const pending = session.confirmationLoad;
      if (!pending) throw new Error('No confirmation selected');
      const current = await loadTarget(session, pending.target);
      if (!current) throw new Error('Record unavailable');
      const [label, description] = confirmations[pending.event];
      const canConfirm = pending.event === 'guide.annul' ? editStates.slice(0, 2).includes(current.status)
        : pending.event === 'guide.reactivate' ? current.status === 'ANULADA' : current.status === 'LIQUIDADO';
      const key = remember(session, { ...pending, target: current, view: 'record-confirm', canConfirm });
      const title = localizeConfirmation(label, pending.title, session.lang);
      return { stateVersion: Number(current.version), zones: { ...accountZones(session),
        title: text(title), description: text(translate(session, description)),
        status: text(translate(session, current.status)),
        'guide-annul': items(canConfirm && pending.event === 'guide.annul' ? [{ key, text: translate(session, label) }] : []),
        'guide-reactivate': items(canConfirm && pending.event === 'guide.reactivate' ? [{ key, text: translate(session, label) }] : []),
        'liquidation-annul': items(canConfirm && pending.event === 'liquidation.annul' ? [{ key, text: translate(session, label) }] : []),
        cancel: items([{ key, text: translate(session, 'Cancel') }]),
      } };
    },
    async handleEvent(resolved, event) {
      const session = storedSession(resolved.id);
      if (!session?.userId) return reject('UNAUTHENTICATED', 'Session expired.');
      const route = await navigation(session, event);
      if (route) return route;
      const ref = session.flowRefs?.get(event.param);
      if (ref?.view !== 'record-confirm' ||
          (ref.event !== event.event && event.event !== 'flow.cancel'))
        return reject('FORBIDDEN', 'Action unavailable.');
      if (event.stateVersion !== Number(ref.target.version))
        return reject('STATE_CONFLICT', 'This record has changed. Refresh and try again.', 'refresh');
      if (event.event === 'flow.cancel') return result(event, {}, openDetail(session, ref.target));
      if (!ref.canConfirm) return reject('FORBIDDEN', 'Action unavailable.');
      const fallback = {
        'guide.annul': 'The guide could not be annulled.',
        'guide.reactivate': 'The guide could not be reactivated.',
        'liquidation.annul': 'The liquidation could not be annulled.',
      };
      return write(session, event, 'record-confirm', ref.target, {}, fallback[event.event]);
    },
  };

  async function dashboardZones(session, page) {
    const { state } = await read('collection-dashboard', session, { size: pageSize, page });
    const money = (n) => formatMoney(n, session.lang);
    const bars = (rows, labels, scale, format = money) => items(rows.map(([key, n], index) => ({
      key: String(index), text: [labels(key), format(n)], numbers: [Math.max(scale, 1), Math.max(n, 0)],
    })));
    const estimated = 'No guides are pending liquidation.';
    return {
      estimate: text(money(state.estimate)), debt: text(money(state.debt)), late: text(String(state.late)),
      'late-estimate': text(money(state.lateEstimate)),
      months: bars(state.months, (key) => localizeFlowText(key, session.lang), state.monthScale),
      states: bars(state.states, (key) => translate(session, key), Math.max(0, ...state.states.map((row) => row[1])),
        (n) => money(n) + ' (' + (state.estimate ? (100 * n / state.estimate).toFixed(0) : '0') + '%)'),
      debtors: bars(state.debtors, (key) => key, state.debtors[0]?.[1] ?? 0),
      'agency-estimates': items(state.agencies.map((a) => ({
        key: a.id, text: [a.name, String(a.guides), String(a.products), money(a.amount)],
      }))),
      'months-empty': text(state.months.length || page > 1 ? '' : translate(session, estimated)),
      'states-empty': text(state.states.length ? '' : translate(session, estimated)),
      'agencies-empty': text(state.agencies.length || page > 1 ? '' : translate(session, estimated)),
      'debtors-empty': text(state.debtors.length ? '' : translate(session, 'There is no outstanding debt.')),
      page: text(String(page)), previous: { disabled: page <= 1 }, next: { disabled: !state.hasNext },
      links: items(Object.entries(reportTargets).map(([key, [, label]]) =>
        ({ key, text: translate(session, label) }))),
    };
  }

  const dashboard = {
    viewId: 'collection-dashboard',
    mayLoad: isAdmin,
    async load(resolved) {
      const session = storedSession(resolved.id);
      if (!isAdmin(session)) throw new Error('Administrator access required.');
      const page = session.reportPage ??= 1;
      return { stateVersion: page, zones: { ...accountZones(session), ...await dashboardZones(session, page) } };
    },
    async handleEvent(resolved, event) {
      const session = storedSession(resolved.id);
      if (!session?.userId) return reject('UNAUTHENTICATED', 'Session expired.');
      if (!isAdmin(session)) return reject('FORBIDDEN', 'Administrator access required.');
      const route = await navigation(session, event);
      if (route) return route;
      if (event.event === 'report.open') {
        const target = reportTargets[event.param]?.[0];
        if (!target) return reject('VALIDATION', 'Action unavailable.');
        return result(event, {}, target);
      }
      if (!['report.next', 'report.previous'].includes(event.event))
        return reject('VALIDATION', 'Action unavailable.');
      const page = Math.max(1, (session.reportPage ?? 1) + (event.event === 'report.next' ? 1 : -1));
      try {
        const zones = await dashboardZones(session, page);
        if (!zones.months.items.length && !zones['agency-estimates'].items.length && page > 1)
          return reject('VALIDATION', 'No more records.');
        session.reportPage = page;
        return result(event, zones);
      } catch { return reject('VALIDATION', 'The dashboard could not be loaded.'); }
    },
  };

  async function reportZones(viewId, session) {
    const { state } = await read(viewId, session);
    const money = (n) => formatMoney(n, session.lang);
    if (viewId === 'report-resumen-guias') {
      return {
        'total-guias': text(String(state.totalGuias)),
        'valor-total': text(money(state.valorTotal)),
        estados: items(state.estados.map((row) => ({
          key: row.id, text: [translate(session, row.id), String(row.value)],
        }))),
      };
    }
    return {
      'guias-emitidas': text(String(state.guiasEmitidas)),
      'valor-entregado': text(money(state.valorEntregado)),
      'total-liquidado': text(money(state.totalLiquidado)),
      'total-cobrado': text(money(state.totalCobrado)),
      'total-pendiente': text(money(state.totalPendiente)),
    };
  }

  function reportView(viewId) {
    return {
      viewId,
      mayLoad: isAdmin,
      async load(resolved) {
        const session = storedSession(resolved.id);
        if (!isAdmin(session)) throw new Error('Administrator access required.');
        return { stateVersion: 0, zones: { ...accountZones(session), ...await reportZones(viewId, session) } };
      },
      async handleEvent(resolved, event) {
        const session = storedSession(resolved.id);
        if (!session?.userId) return reject('UNAUTHENTICATED', 'Session expired.');
        if (!isAdmin(session)) return reject('FORBIDDEN', 'Administrator access required.');
        const route = await navigation(session, event);
        if (route) return route;
        if (event.event === 'report.back') return result(event, {}, 'collection-dashboard');
        return reject('VALIDATION', 'Action unavailable.');
      },
    };
  }

  function pagedReportView(viewId, buildZones, onEvent) {
    return {
      viewId,
      mayLoad: isAdmin,
      async load(resolved) {
        const session = storedSession(resolved.id);
        if (!isAdmin(session)) throw new Error('Administrator access required.');
        session.reportPages ??= {};
        const page = session.reportPages[viewId] ??= 1;
        return { stateVersion: page, zones: { ...accountZones(session), ...await buildZones(session, page) } };
      },
      async handleEvent(resolved, event) {
        const session = storedSession(resolved.id);
        if (!session?.userId) return reject('UNAUTHENTICATED', 'Session expired.');
        if (!isAdmin(session)) return reject('FORBIDDEN', 'Administrator access required.');
        const route = await navigation(session, event);
        if (route) return route;
        if (event.event === 'report.back') return result(event, {}, 'collection-dashboard');
        if (onEvent) {
          const handled = await onEvent(session, event);
          if (handled) return handled;
        }
        if (!['report.next', 'report.previous'].includes(event.event))
          return reject('VALIDATION', 'Action unavailable.');
        session.reportPages ??= {};
        const page = Math.max(1, (session.reportPages[viewId] ?? 1) + (event.event === 'report.next' ? 1 : -1));
        try {
          const zones = await buildZones(session, page);
          if (!zones.items.items.length && page > 1)
            return reject('VALIDATION', 'No more records.');
          session.reportPages[viewId] = page;
          return result(event, zones);
        } catch { return reject('VALIDATION', 'The report could not be loaded.'); }
      },
    };
  }

  const pager = (page, state) => ({ page: text(String(page)),
    previous: { disabled: page <= 1 }, next: { disabled: !state.hasNext } });

  async function cobranzasZones(session, page) {
    const { state } = await read('report-cobranzas-por-periodo', session, { page, size: pageSize });
    const money = (n) => formatMoney(n, session.lang);
    return { total: text(String(state.total)), ...pager(page, state),
      items: items(state.items.map((row) => ({ key: row.id,
        text: [row.date, row.agency, translate(session, row.status), money(row.amount), money(row.paid), money(row.pending)] }))) };
  }

  function guideListZones(viewId) {
    return async (session, page) => {
      const { state } = await read(viewId, session, { page, size: pageSize });
      return { total: text(String(state.total)), ...pager(page, state),
        items: items(state.items.map((row) => ({ key: row.id,
          text: [row.number, row.date, row.agency, translate(session, row.status), String(row.days)] }))) };
    };
  }

  async function desempenoZones(session, page) {
    const { state } = await read('report-desempeno-agencias', session, { page, size: pageSize });
    const money = (n) => formatMoney(n, session.lang);
    return { total: text(String(state.total)), ...pager(page, state),
      items: items(state.items.map((row) => ({ key: row.id,
        text: [row.code, row.agency, String(row.guides), money(row.sold), money(row.collected), money(row.pending)] }))) };
  }

  async function deudaZones(session, page) {
    const { state } = await read('report-deuda-pendiente', session, { page, size: pageSize });
    const money = (n) => formatMoney(n, session.lang);
    const scale = Math.max(0, ...state.buckets.map(([, n]) => n));
    return { total: text(money(state.total)), count: text(String(state.count)), ...pager(page, state),
      buckets: items(state.buckets.map(([label, n], index) => ({
        key: String(index), text: [label, money(n)], numbers: [Math.max(scale, 1), Math.max(n, 0)] }))),
      items: items(state.items.map((row) => ({ key: row.id,
        text: [row.guide, row.agency, row.date, String(row.days), money(row.pending)] }))) };
  }

  async function porProductoZones(session, page) {
    const { state } = await read('report-por-producto', session, { page, size: pageSize });
    const money = (n) => formatMoney(n, session.lang);
    return { total: text(String(state.total)), ...pager(page, state),
      items: items(state.items.map((row) => ({ key: row.id,
        text: [row.code, row.product, String(row.delivered), String(row.sold), row.soldRate + '%', money(row.income), row.stock] }))) };
  }

  async function agenciasReportZones(session, page) {
    const { state } = await read('report-agencias', session, { page, size: pageSize });
    return { total: text(String(state.total)), ...pager(page, state),
      items: items(state.items.map((row) => ({ key: row.id,
        text: [row.code, row.agency, row.owner, row.agent, translate(session, row.status), String(row.guides), String(row.activeGuides)] }))) };
  }

  async function kardexZones(session, page) {
    const product = session.kardexProduct ?? '0';
    const { state } = await read('report-kardex-inventario', session,
      { page, size: pageSize, ...(product !== '0' ? { product_id: product } : {}) });
    return { total: text(String(state.total)), ...pager(page, state),
      product: { items: [{ key: '0', text: translate(session, 'All products') },
        ...state.products.map((row) => ({ key: row.key, text: row.label }))], value: product },
      items: items(state.items.map((row) => ({ key: row.id,
        text: [row.date, row.product, translate(session, row.type), row.quantity, row.notes] }))) };
  }

  async function rankingZones(session, page) {
    const { state } = await read('report-ranking-agencias-venta', session, { page, size: pageSize });
    const scale = 100;
    return { total: text(String(state.total)), ...pager(page, state),
      bars: items(state.items.slice(0, 10).map((row) => ({ key: row.id,
        text: [row.agency, row.soldRate + '%'], numbers: [scale, Math.round(Number(row.soldRate))] }))),
      items: items(state.items.map((row) => ({ key: row.id,
        text: [row.agency, String(row.delivered), String(row.sold), String(row.returned), row.soldRate + '%'] }))) };
  }

  async function porVencerZones(session, page) {
    const { state } = await read('report-guias-por-vencer', session, { page, size: pageSize });
    return { total: text(String(state.total)), ...pager(page, state),
      items: items(state.items.map((row) => ({ key: row.id,
        text: [row.number, row.date, row.agency, String(row.elapsed), String(row.remaining)] }))) };
  }

  async function distribucionZones(session, page) {
    const { state } = await read('report-distribucion', session, { page, size: pageSize });
    return { total: text(String(state.total)), ...pager(page, state), columns: text(state.columns),
      'grand-total': text(state.grandTotal),
      items: items(state.items.map((row) => ({ key: row.id, text: [row.agency, row.total, row.values] }))) };
  }

  async function detalleZones(session, page) {
    const { state } = await read('report-detalle-por-agencia', session, { page, size: pageSize });
    const money = (n) => formatMoney(n, session.lang);
    return { total: text(String(state.total)), ...pager(page, state),
      'en-venta': text(String(state.enVenta)), 'near-due': text(String(state.nearDue)),
      overdue: text(String(state.overdue)), partial: text(String(state.partial)),
      'total-guides': text(String(state.totalGuides)), 'grand-total': text(money(state.grandTotal)),
      items: items(state.items.map((row) => ({ key: row.id,
        text: [row.agency, row.guide, row.product, String(row.quantity), money(row.estimate)] }))) };
  }

  async function topAgenciasZones(session) {
    const { state } = await read('report-top-agencias-productos', session);
    return { items: items(state.items.map((row) => ({ key: row.id,
      text: [row.agency, String(row.products)], numbers: [row.scale, row.products] }))) };
  }

  const kardexFilter = async (session, event) => {
    if (event.event !== 'report.filter') return null;
    if (!plain(event.payload.product, 10)) return reject('VALIDATION', 'Invalid product.');
    session.kardexProduct = event.payload.product || '0';
    try {
      const zones = await kardexZones(session, 1);
      session.reportPages ??= {};
      session.reportPages['report-kardex-inventario'] = 1;
      return result(event, zones);
    } catch { return reject('VALIDATION', 'The report could not be loaded.'); }
  };

  return { fromDetail, views: [form('guide-edit', false), form('liquidation-form', true), liquidationBatch, confirm, dashboard,
    reportView('report-resumen-guias'), reportView('report-resumen-periodo'),
    pagedReportView('report-cobranzas-por-periodo', cobranzasZones),
    pagedReportView('report-guias-pendientes', guideListZones('report-guias-pendientes')),
    pagedReportView('report-guias-pendientes-liquidacion', guideListZones('report-guias-pendientes-liquidacion')),
    pagedReportView('report-desempeno-agencias', desempenoZones),
    pagedReportView('report-deuda-pendiente', deudaZones),
    pagedReportView('report-por-producto', porProductoZones),
    pagedReportView('report-agencias', agenciasReportZones),
    pagedReportView('report-kardex-inventario', kardexZones, kardexFilter),
    pagedReportView('report-ranking-agencias-venta', rankingZones),
    pagedReportView('report-guias-por-vencer', porVencerZones),
    pagedReportView('report-distribucion', distribucionZones),
    pagedReportView('report-detalle-por-agencia', detalleZones),
    reportView('report-top-agencias-productos', topAgenciasZones)] };
}
