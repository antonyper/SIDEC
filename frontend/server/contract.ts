import { allow, collection, defineContract, LOCAL, money, number, options, publicEvent, publicLoad, text, value } from '@luxel-framework/compiler/config';

const staff = ['admin', 'operador'];
const navigation = {
  'nav.language-en': allow(staff, { effect: 'read' }),
  'nav.language-es': allow(staff, { effect: 'read' }),
  'nav.dashboard': allow(staff, { effect: 'read' }),
  'nav.agencies': allow(staff, { effect: 'read' }),
  'nav.collections': allow(staff, { effect: 'read' }),
  'nav.products': allow(staff, { effect: 'read' }),
  'nav.guides': allow(staff, { effect: 'read' }),
  'nav.liquidations': allow(staff, { effect: 'read' }),
  'nav.inventory': allow(staff, { effect: 'read' }),
  'session.logout': allow(staff),
  'nav.users': allow(['admin'], { effect: 'read' }),
  'nav.reports': allow(['admin'], { effect: 'read', refs: { param: LOCAL } }),
};

const identity = { name: text(), role: text(), reports: collection({ key: 'id', fields: { label: text() } }) };
const command = collection({ key: 'id', fields: { label: text() } });
const ref = { param: LOCAL };
const readRef = allow(staff, { effect: 'read', refs: ref });
const editRefs = { ...ref, 'lines.product': LOCAL };
const linePager = { linePage: text(), lineNext: command, linePrevious: command };
const chartNumber = number({ min: 0, max: Number.MAX_SAFE_INTEGER });
const chart = collection({ key: 'id', fields: { label: text(), display: text(), value: chartNumber, scale: chartNumber } });

export default defineContract({
  login: { load: publicLoad(), lockScope: 'user', state: {}, events: { 'session.login': publicEvent(),
    'nav.language-en': publicEvent(), 'nav.language-es': publicEvent() } },
  dashboard: {
    load: allow(staff),
    lockScope: 'view',
    state: { identity, dashboard: { agencies: text(), guides: text(), collections: text(), pending: text(), outstanding: money(),
      adminLinks: collection({ key: 'id', fields: { label: text() } }) } },
    events: { ...navigation, 'nav.users': allow(['admin'], { effect: 'read', refs: { param: LOCAL } }) },
  },
  agencies: {
    load: allow(staff),
    lockScope: 'view',
    state: { identity, agencies: { items: collection({ key: 'id', fields: {
      code: text(), name: text(), owner: text(), agent: text(), phone: text(), status: text(),
    } }), total: text(), page: text(), statuses: options({ max: 3 }) } },
    events: {
      ...navigation,
      'agencies.search': allow(staff, { effect: 'read', refs: { status: LOCAL } }),
      'agencies.next': allow(staff, { effect: 'read' }),
      'agencies.previous': allow(staff, { effect: 'read' }),
      'agency.select': allow(staff, { effect: 'read', refs: { param: 'agency' } }),
      'agency.new': allow(staff),
    },
  },
  products: {
    load: allow(staff),
    lockScope: 'view',
    state: { identity, products: { items: collection({ key: 'id', fields: {
      code: text(), name: text(), category: text(), price: money(), status: text(),
    } }), total: text(), page: text(), statuses: options({ max: 3 }) } },
    events: { ...navigation,
      'products.search': allow(staff, { effect: 'read', refs: { status: LOCAL } }),
      'products.next': allow(staff, { effect: 'read' }),
      'products.previous': allow(staff, { effect: 'read' }),
      'product.select': allow(staff, { effect: 'read', refs: { param: 'product' } }),
      'product.new': allow(staff),
    },
  },
  collections: {
    load: allow(staff),
    lockScope: 'view',
    state: { identity, collectionList: {
      items: collection({ key: 'id', fields: { guide: text(), agency: text(), status: text(), amount: money(), paid: money(), pending: money() } }),
      total: text(), page: text(), pendingTotal: money(),
      statuses: options({ max: 4 }), sorts: options({ max: 4 }),
    } },
    events: {
      ...navigation,
      'collections.search': allow(staff, { effect: 'read', refs: { status: LOCAL, sort: LOCAL } }),
      'collections.next': allow(staff, { effect: 'read' }),
      'collections.previous': allow(staff, { effect: 'read' }),
      'collection.open': allow(staff, { effect: 'read', refs: { param: 'collection' } }),
    },
  },
  ...Object.fromEntries(['guides', 'liquidations', 'inventory'].map((view) => [view, {
    load: allow(staff),
    lockScope: 'view',
    state: { identity, catalog: { items: collection({ key: 'id', fields: { code: text(), name: text(), detail: text(), status: text(), amount: text() } }), total: text(), page: text(), ...(view === 'guides' ? { statuses: options({ max: 6 }) } : {}) } },
    events: { ...navigation,
      [`${view}.search`]: allow(staff, { effect: 'read', ...(view === 'guides' ? { refs: { status: LOCAL } } : {}) }),
      [`${view}.next`]: allow(staff, { effect: 'read' }),
      [`${view}.previous`]: allow(staff, { effect: 'read' }),
      [`${view}.open`]: allow(staff, { effect: 'read', refs: { param: 'record' } }),
      ...(view === 'guides' ? { 'guide.new': allow(staff) } : {}),
      ...(view === 'liquidations' ? { 'liquidation.new': allow(staff, { effect: 'read' }) } : {}),
    },
  }])),
  'guide-form': {
    load: allow(staff),
    lockScope: 'user',
    state: { identity, guideForm: {
      number: text(), date: text(), agency: text(), notes: text(), productquery: text(), catalogNote: text(), total: text(),
      agencies: options({ max: 512 }), products: options({ max: 121 }), rates: options({ max: 20 }),
      lines: collection({ key: 'id', fields: {
        product: value(), qty: value(), price: value(), rate: value(),
        subtotal: text(), agencytotal: text(),
      } }),
    } },
    events: { ...navigation,
      'guide.cancel': allow(staff),
      'guide.agency': allow(staff, { effect: 'read', refs: {
        agency: 'agency', defaultrate: LOCAL, 'lines.product': 'product',
      } }),
      'guide.add-line': allow(staff, { effect: 'read', refs: {
        agency: 'agency', defaultrate: LOCAL, 'lines.product': 'product',
      } }),
      'guide.find-products': allow(staff, { effect: 'read', refs: {
        agency: 'agency', defaultrate: LOCAL, 'lines.product': 'product',
      } }),
      'guide.clear-products': allow(staff, { effect: 'read', refs: {
        agency: 'agency', defaultrate: LOCAL, 'lines.product': 'product',
      } }),
      'guide.remove-line': allow(staff, { effect: 'read', refs: {
        param: LOCAL, 'lines.product': 'product',
      } }),
      'guide.line-change': allow(staff, { effect: 'read', refs: { param: LOCAL, 'lines.product': 'product' } }),
      'guide.save': allow(staff, { refs: { agency: 'agency', 'lines.product': 'product' } }),
    },
  },
  'catalog-detail': {
    load: allow(staff),
    lockScope: 'view',
    state: { identity, record: {
      title: text(), kind: text(), code: text(), date: text(), dateLabel: text(),
      status: text(), notes: text(), notesLabel: text(), agency: text(),
      edit: command, liquidate: command, annul: command, reactivate: command, annulliquidation: command, pdf: command,
      summary: collection({ key: 'id', fields: { amount: text(), paidLabel: text(), paid: text(), pendingLabel: text(), pending: text(), status: text() } }),
      liquidationLines: collection({ key: 'id', fields: {
        label: text(), price: text(), agencyPrice: text(), delivered: text(), sold: text(), returned: text(), soldRate: text(), total: text(),
      } }),
      related: collection({ key: 'id', fields: { label: text() } }),
      total: text(), page: text(),
      items: collection({ key: 'id', fields: { label: text(), detail: text() } }),
      adminActions: collection({ key: 'id', fields: { label: text() } }),
      editableMovements: collection({ key: 'id', fields: { label: text() } }),
    } },
    events: { ...navigation, 'record.back': allow(staff, { effect: 'read' }),
      'record.open-related': readRef,
      'guide.edit': readRef, 'guide.annul-request': readRef, 'guide.reactivate-request': readRef,
      'liquidation.start': readRef, 'liquidation.annul-request': readRef, 'record.download': readRef,
      'record.next': allow(staff, { effect: 'read' }),
      'record.previous': allow(staff, { effect: 'read' }),
      'inventory.movement-new': allow(['admin'], { refs: { param: LOCAL } }),
      'inventory.movement-edit': allow(['admin'], { refs: { param: 'movement' } }) },
  },
  'guide-edit': {
    load: allow(staff), lockScope: 'view',
    state: { identity, edit: {
      ...linePager, title: text(), total: text(), agencies: options({ max: 512 }), statuses: options({ max: 4 }),
      products: options({ max: 121 }), commands: command,
      lines: collection({ key: 'id', fields: {
        product: value(), qty: value(), price: value(), rate: value(),
        subtotal: text(), unit: text(), total: text(),
      } }),
      locked: collection({ key: 'id', fields: { name: text(), qty: text(), price: text(), rate: text(), total: text() } }),
    } },
    events: { ...navigation,
      'guide.update': allow(staff, { refs: { ...editRefs, agency: LOCAL, status: LOCAL } }),
      'guide.add-edit-line': allow(staff, { effect: 'read', refs: editRefs }),
      'guide.edit-line': allow(staff, { effect: 'read', refs: editRefs }),
      'guide.remove-edit-line': allow(staff, { effect: 'read', refs: editRefs }),
      'guide.find-edit-products': allow(staff, { effect: 'read', refs: editRefs }),
      'flow.line-next': allow(staff, { effect: 'read', refs: editRefs }),
      'flow.line-previous': allow(staff, { effect: 'read', refs: editRefs }),
      'flow.cancel': readRef,
    },
  },
  'liquidation-form': {
    load: allow(staff), lockScope: 'view',
    state: { identity, liquidation: {
      ...linePager, guide: text(), agency: text(), total: text(), notice: text(), page: text(), commands: command,
      choices: collection({ key: 'id', fields: { label: text(), agency: text(), action: text() } }),
      lines: collection({ key: 'id', fields: {
        name: text(), qty: text(), sold: text(), soldRate: text(), price: text(), subtotal: text(),
        returned: value(), rate: value(), unit: value(),
      } }),
    } },
    events: { ...navigation, 'liquidation.choose-guide': readRef,
      'liquidation.search': allow(staff, { effect: 'read' }),
      'liquidation.next': allow(staff, { effect: 'read' }),
      'liquidation.previous': allow(staff, { effect: 'read' }),
      'liquidation.line': readRef, 'liquidation.remove-line': readRef,
      'flow.line-next': readRef, 'flow.line-previous': readRef,
      'liquidation.create': allow(staff, { refs: ref }),
      'flow.cancel': readRef,
    },
  },
  'record-confirm': {
    load: allow(staff), lockScope: 'view',
    state: { identity, confirmation: {
      title: text(), description: text(), status: text(),
      guideAnnul: command, guideReactivate: command, liquidationAnnul: command, cancel: command,
    } },
    events: { ...navigation, 'guide.annul': allow(staff, { refs: ref }),
      'guide.reactivate': allow(staff, { refs: ref }),
      'liquidation.annul': allow(staff, { refs: ref }), 'flow.cancel': readRef,
    },
  },
  'collection-dashboard': {
    load: allow(['admin']), lockScope: 'view',
    state: { identity, report: {
      estimate: text(), debt: text(), late: text(), lateEstimate: text(), page: text(),
      months: chart, states: chart, debtors: chart,
      agencies: collection({ key: 'id', fields: { name: text(), guides: text(), products: text(), amount: text() } }),
      monthsEmpty: text(), statesEmpty: text(), agenciesEmpty: text(), debtorsEmpty: text(),
    } },
    events: { ...navigation, 'report.next': allow(['admin'], { effect: 'read' }),
      'report.previous': allow(['admin'], { effect: 'read' }),
    },
  },
  'movement-form': {
    load: allow(['admin']),
    lockScope: 'view',
    state: { identity, movement: {
      title: text(), product: text(), type: text(), quantity: text(), date: text(),
      notes: text(), types: options({ max: 2 }) } },
    events: { ...navigation,
      'inventory.movement-save': allow(['admin'], { refs: { type: LOCAL } }),
      'inventory.movement-cancel': allow(['admin']) },
  },
  users: {
    load: allow(['admin']),
    lockScope: 'view',
    state: { identity, users: {
      items: collection({ key: 'id', fields: { name: text(), username: text(), role: text(), status: text() } }),
      total: text(), page: text() } },
    events: { ...navigation, 'users.search': allow(['admin'], { effect: 'read' }),
      'users.next': allow(['admin'], { effect: 'read' }),
      'users.previous': allow(['admin'], { effect: 'read' }),
      'user.select': allow(['admin'], { effect: 'read', refs: { param: 'user' } }),
      'user.new': allow(['admin']) },
  },
  'user-form': {
    load: allow(['admin']),
    lockScope: 'view',
    state: { identity, userForm: {
      title: text(), name: text(), username: text(), role: text(),
      roles: options({ max: 2 }) } },
    events: { ...navigation, 'user.save': allow(['admin'], { refs: { role: LOCAL } }),
      'user.cancel': allow(['admin']) },
  },
  'user-detail': {
    load: allow(['admin']),
    lockScope: 'view',
    state: { identity, user: {
      name: text(), username: text(), role: text(), status: text(),
      accessRows: collection({ key: 'id', fields: { code: text(), name: text(), assigned: text(), action: text() } }),
      total: text(), page: text() } },
    events: { ...navigation, 'user.edit': allow(['admin']),
      'user.toggle-status': allow(['admin']), 'user.agency': allow(['admin'], { refs: { param: 'agency' } }),
      'user.next': allow(['admin'], { effect: 'read' }),
      'user.previous': allow(['admin'], { effect: 'read' }),
      'user.back': allow(['admin'], { effect: 'read' }) },
  },
  'agency-detail': {
    load: allow(staff),
    lockScope: 'view',
    state: { identity, agency: { name: text(), code: text(), address: text(), owner: text(),
      agent: text(), phone: text(), status: text(),
      collections: collection({ key: 'id', fields: { label: text() } }) } },
    events: { ...navigation, 'collection.select': allow(staff, { effect: 'read', refs: { param: 'collection' } }),
      'agency.edit': allow(staff), 'agency.change-status-request': allow(staff),
      'agency.delete-request': allow(staff) },
  },
  'agency-form': {
    load: allow(staff),
    lockScope: 'view',
    state: { identity, agencyForm: { name: text(), owner: text(), agent: text(), phone: text(),
      address: text(), title: text(), summary: text() } },
    events: { ...navigation, 'agency.save': allow(staff), 'agency.cancel': allow(staff) },
  },
  'agency-confirm': {
    load: allow(staff),
    lockScope: 'view',
    state: { identity, agencyConfirm: { name: text(), status: text(), action: text() } },
    events: { ...navigation, 'agency.confirm': allow(staff), 'agency.cancel': allow(staff) },
  },
  'product-detail': {
    load: allow(staff),
    lockScope: 'view',
    state: { identity, product: { name: text(), code: text(), category: text(),
      price: money(), status: text() } },
    events: { ...navigation, 'product.edit': allow(staff),
      'product.change-status-request': allow(staff), 'product.delete-request': allow(staff) },
  },
  'product-form': {
    load: allow(staff),
    lockScope: 'view',
    state: { identity, productForm: { name: text(), category: text(), price: text(), title: text(), summary: text() } },
    events: { ...navigation, 'product.save': allow(staff), 'product.cancel': allow(staff) },
  },
  'product-confirm': {
    load: allow(staff),
    lockScope: 'view',
    state: { identity, productConfirm: { name: text(), status: text(), action: text() } },
    events: { ...navigation, 'product.confirm': allow(staff), 'product.cancel': allow(staff) },
  },
  'collection-detail': {
    load: allow(staff),
    lockScope: 'view',
    state: { identity, collection: { agency: text(), amount: money(), paid: money(), pending: money(), status: text() } },
    events: { ...navigation, 'collection.mark-collected': allow(staff),
      'collection.payment-request': allow(staff) },
    messages: { collectionMarked: 'Collection marked as paid.' },
  },
  'collection-payment': {
    load: allow(staff),
    lockScope: 'view',
    state: { identity, payment: { agency: text(), amount: money(), current: money(), status: text() } },
    events: { ...navigation, 'collection.payment': allow(staff),
      'collection.cancel': allow(staff) },
  },
});
