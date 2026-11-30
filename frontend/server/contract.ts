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
    state: { dashboard: { agencies: text(), guides: text(), collections: text(), pending: text(), outstanding: money() } },
    events: { ...navigation },
  },
  agencies: {
    state: { agencies: { items: collection({ key: 'id', fields: { label: text() } }), total: text(), page: text() } },
    events: {
      ...navigation,
      'agencies.search': allow(staff, { effect: 'read' }),
      'agencies.next': allow(staff, { effect: 'read' }),
      'agencies.previous': allow(staff, { effect: 'read' }),
      'agency.select': allow(staff, { effect: 'read', refs: { param: 'agency' } }),
    },
  },
  collections: {
    state: { collectionList: {
      items: collection({ key: 'id', fields: { label: text() } }),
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
  ...Object.fromEntries(['products', 'guides', 'liquidations', 'inventory'].map((view) => [view, {
    state: { catalog: { items: collection({ key: 'id', fields: { label: text() } }), total: text(), page: text() } },
    events: { ...navigation,
      [`${view}.search`]: allow(staff, { effect: 'read' }),
      [`${view}.next`]: allow(staff, { effect: 'read' }),
      [`${view}.previous`]: allow(staff, { effect: 'read' }),
    },
  }])),
  'agency-detail': {
    state: { agency: { name: text(), code: text(), address: text(), status: text(), collections: collection({ key: 'id', fields: { label: text() } }) } },
    events: { ...navigation, 'collection.select': allow(staff, { effect: 'read', refs: { param: 'collection' } }) },
  },
  'collection-detail': {
    state: { collection: { agency: text(), amount: money(), paid: money(), pending: money(), status: text() } },
    events: { ...navigation, 'collection.mark-collected': allow(staff) },
    messages: { collectionMarked: 'Collection marked as paid.' },
  },
});
