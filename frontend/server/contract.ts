import { allow, collection, defineContract, LOCAL, money, options, publicEvent, text } from '@aegis/compiler/config';

const staff = ['admin', 'operador'];
const navigation = {
  'nav.dashboard': allow(staff, { effect: 'read' }),
  'nav.agencies': allow(staff, { effect: 'read' }),
  'nav.collections': allow(staff, { effect: 'read' }),
  'nav.products': allow(staff, { effect: 'read' }),
  'nav.guides': allow(staff, { effect: 'read' }),
  'nav.liquidations': allow(staff, { effect: 'read' }),
  'nav.inventory': allow(staff, { effect: 'read' }),
  'session.logout': allow(staff),
};

export default defineContract({
  login: { state: {}, events: { 'session.login': publicEvent() } },
  dashboard: {
    state: { identity: { name: text(), role: text() }, dashboard: { agencies: text(), guides: text(), collections: text(), pending: text(), outstanding: money() } },
    events: { ...navigation },
  },
  agencies: {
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
    state: { identity: { name: text(), role: text() }, collectionList: {
      items: collection({ key: 'id', fields: { guide: text(), agency: text(), status: text(), pending: money() } }),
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
    state: { identity: { name: text(), role: text() }, catalog: { items: collection({ key: 'id', fields: { code: text(), name: text(), detail: text(), status: text(), amount: text() } }), total: text(), page: text() } },
    events: { ...navigation,
      [`${view}.search`]: allow(staff, { effect: 'read' }),
      [`${view}.next`]: allow(staff, { effect: 'read' }),
      [`${view}.previous`]: allow(staff, { effect: 'read' }),
      [`${view}.open`]: allow(staff, { effect: 'read', refs: { param: 'record' } }),
    },
  }])),
  'catalog-detail': {
    state: { identity: { name: text(), role: text() }, record: {
      title: text(), kind: text(), code: text(), date: text(), dateLabel: text(),
      status: text(), notes: text(), notesLabel: text(),
      total: text(), page: text(),
      items: collection({ key: 'id', fields: { label: text(), detail: text() } }),
    } },
    events: { ...navigation, 'record.back': allow(staff, { effect: 'read' }),
      'record.next': allow(staff, { effect: 'read' }),
      'record.previous': allow(staff, { effect: 'read' }) },
  },
  'agency-detail': {
    state: { identity: { name: text(), role: text() }, agency: { name: text(), code: text(), address: text(), owner: text(),
      agent: text(), phone: text(), status: text(),
      collections: collection({ key: 'id', fields: { label: text() } }) } },
    events: { ...navigation, 'collection.select': allow(staff, { effect: 'read', refs: { param: 'collection' } }),
      'agency.edit': allow(staff), 'agency.change-status-request': allow(staff),
      'agency.delete-request': allow(staff) },
  },
  'agency-form': {
    state: { identity: { name: text(), role: text() }, agencyForm: { name: text(), owner: text(), agent: text(), phone: text(),
      address: text(), title: text(), summary: text() } },
    events: { ...navigation, 'agency.save': allow(staff), 'agency.cancel': allow(staff) },
  },
  'agency-confirm': {
    state: { identity: { name: text(), role: text() }, agencyConfirm: { name: text(), status: text(), action: text() } },
    events: { ...navigation, 'agency.confirm': allow(staff), 'agency.cancel': allow(staff) },
  },
  'product-detail': {
    state: { identity: { name: text(), role: text() }, product: { name: text(), code: text(), category: text(),
      price: money(), status: text() } },
    events: { ...navigation, 'product.edit': allow(staff),
      'product.change-status-request': allow(staff), 'product.delete-request': allow(staff) },
  },
  'product-form': {
    state: { identity: { name: text(), role: text() }, productForm: { name: text(), category: text(), price: text(), title: text(), summary: text() } },
    events: { ...navigation, 'product.save': allow(staff), 'product.cancel': allow(staff) },
  },
  'product-confirm': {
    state: { identity: { name: text(), role: text() }, productConfirm: { name: text(), status: text(), action: text() } },
    events: { ...navigation, 'product.confirm': allow(staff), 'product.cancel': allow(staff) },
  },
  'collection-detail': {
    state: { identity: { name: text(), role: text() }, collection: { agency: text(), amount: money(), paid: money(), pending: money(), status: text() } },
    events: { ...navigation, 'collection.mark-collected': allow(staff),
      'collection.payment-request': allow(staff) },
    messages: { collectionMarked: 'Collection marked as paid.' },
  },
  'collection-payment': {
    state: { identity: { name: text(), role: text() }, payment: { agency: text(), amount: money(), current: money(), status: text() } },
    events: { ...navigation, 'collection.payment': allow(staff),
      'collection.cancel': allow(staff) },
  },
});
