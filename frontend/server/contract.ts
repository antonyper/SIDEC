import { allow, collection, defineContract, LOCAL, money, options, publicEvent, publicLoad, text, value } from '@luxel-framework/compiler/config';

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
};

export default defineContract({
  login: { load: publicLoad(), state: {}, events: { 'session.login': publicEvent(),
    'nav.language-en': publicEvent(), 'nav.language-es': publicEvent() } },
  dashboard: {
    load: allow(staff),
    state: { identity: { name: text(), role: text() }, dashboard: { agencies: text(), guides: text(), collections: text(), pending: text(), outstanding: money(),
      adminLinks: collection({ key: 'id', fields: { label: text() } }) } },
    events: { ...navigation, 'nav.users': allow(['admin'], { effect: 'read', refs: { param: LOCAL } }) },
  },
  agencies: {
    load: allow(staff),
    state: { identity: { name: text(), role: text() }, agencies: { items: collection({ key: 'id', fields: {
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
    state: { identity: { name: text(), role: text() }, products: { items: collection({ key: 'id', fields: {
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
    state: { identity: { name: text(), role: text() }, collectionList: {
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
    state: { identity: { name: text(), role: text() }, catalog: { items: collection({ key: 'id', fields: { code: text(), name: text(), detail: text(), status: text(), amount: text() } }), total: text(), page: text(), ...(view === 'guides' ? { statuses: options({ max: 6 }) } : {}) } },
    events: { ...navigation,
      [`${view}.search`]: allow(staff, { effect: 'read', ...(view === 'guides' ? { refs: { status: LOCAL } } : {}) }),
      [`${view}.next`]: allow(staff, { effect: 'read' }),
      [`${view}.previous`]: allow(staff, { effect: 'read' }),
      [`${view}.open`]: allow(staff, { effect: 'read', refs: { param: 'record' } }),
      ...(view === 'guides' ? { 'guide.new': allow(staff) } : {}),
    },
  }])),
  'guide-form': {
    load: allow(staff),
    state: { identity: { name: text(), role: text() }, guideForm: {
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
    state: { identity: { name: text(), role: text() }, record: {
      title: text(), kind: text(), code: text(), date: text(), dateLabel: text(),
      status: text(), notes: text(), notesLabel: text(), financial: text(),
      related: collection({ key: 'id', fields: { label: text() } }),
      total: text(), page: text(),
      items: collection({ key: 'id', fields: { label: text(), detail: text() } }),
      adminActions: collection({ key: 'id', fields: { label: text() } }),
      editableMovements: collection({ key: 'id', fields: { label: text() } }),
    } },
    events: { ...navigation, 'record.back': allow(staff, { effect: 'read' }),
      'record.open-related': allow(staff, { effect: 'read', refs: { param: LOCAL } }),
      'record.next': allow(staff, { effect: 'read' }),
      'record.previous': allow(staff, { effect: 'read' }),
      'inventory.movement-new': allow(['admin'], { refs: { param: LOCAL } }),
      'inventory.movement-edit': allow(['admin'], { refs: { param: 'movement' } }) },
  },
  'movement-form': {
    load: allow(['admin']),
    state: { identity: { name: text(), role: text() }, movement: {
      title: text(), product: text(), type: text(), quantity: text(), date: text(),
      notes: text(), types: options({ max: 2 }) } },
    events: { ...navigation,
      'inventory.movement-save': allow(['admin'], { refs: { type: LOCAL } }),
      'inventory.movement-cancel': allow(['admin']) },
  },
  users: {
    load: allow(['admin']),
    state: { identity: { name: text(), role: text() }, users: {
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
    state: { identity: { name: text(), role: text() }, userForm: {
      title: text(), name: text(), username: text(), role: text(),
      roles: options({ max: 2 }) } },
    events: { ...navigation, 'user.save': allow(['admin'], { refs: { role: LOCAL } }),
      'user.cancel': allow(['admin']) },
  },
  'user-detail': {
    load: allow(['admin']),
    state: { identity: { name: text(), role: text() }, user: {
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
    state: { identity: { name: text(), role: text() }, agency: { name: text(), code: text(), address: text(), owner: text(),
      agent: text(), phone: text(), status: text(),
      collections: collection({ key: 'id', fields: { label: text() } }) } },
    events: { ...navigation, 'collection.select': allow(staff, { effect: 'read', refs: { param: 'collection' } }),
      'agency.edit': allow(staff), 'agency.change-status-request': allow(staff),
      'agency.delete-request': allow(staff) },
  },
  'agency-form': {
    load: allow(staff),
    state: { identity: { name: text(), role: text() }, agencyForm: { name: text(), owner: text(), agent: text(), phone: text(),
      address: text(), title: text(), summary: text() } },
    events: { ...navigation, 'agency.save': allow(staff), 'agency.cancel': allow(staff) },
  },
  'agency-confirm': {
    load: allow(staff),
    state: { identity: { name: text(), role: text() }, agencyConfirm: { name: text(), status: text(), action: text() } },
    events: { ...navigation, 'agency.confirm': allow(staff), 'agency.cancel': allow(staff) },
  },
  'product-detail': {
    load: allow(staff),
    state: { identity: { name: text(), role: text() }, product: { name: text(), code: text(), category: text(),
      price: money(), status: text() } },
    events: { ...navigation, 'product.edit': allow(staff),
      'product.change-status-request': allow(staff), 'product.delete-request': allow(staff) },
  },
  'product-form': {
    load: allow(staff),
    state: { identity: { name: text(), role: text() }, productForm: { name: text(), category: text(), price: text(), title: text(), summary: text() } },
    events: { ...navigation, 'product.save': allow(staff), 'product.cancel': allow(staff) },
  },
  'product-confirm': {
    load: allow(staff),
    state: { identity: { name: text(), role: text() }, productConfirm: { name: text(), status: text(), action: text() } },
    events: { ...navigation, 'product.confirm': allow(staff), 'product.cancel': allow(staff) },
  },
  'collection-detail': {
    load: allow(staff),
    state: { identity: { name: text(), role: text() }, collection: { agency: text(), amount: money(), paid: money(), pending: money(), status: text() } },
    events: { ...navigation, 'collection.mark-collected': allow(staff),
      'collection.payment-request': allow(staff) },
    messages: { collectionMarked: 'Collection marked as paid.' },
  },
  'collection-payment': {
    load: allow(staff),
    state: { identity: { name: text(), role: text() }, payment: { agency: text(), amount: money(), current: money(), status: text() } },
    events: { ...navigation, 'collection.payment': allow(staff),
      'collection.cancel': allow(staff) },
  },
});
