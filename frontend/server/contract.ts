import { allow, collection, defineContract, money, publicEvent, text } from '@aegis/compiler/config';

const staff = ['admin', 'operador'];

export default defineContract({
  login: { state: {}, events: { 'session.login': publicEvent() } },
  agencies: {
    state: { agencies: { items: collection({ key: 'id', fields: { label: text() } }), total: text(), page: text() } },
    events: {
      'agencies.search': allow(staff, { effect: 'read' }),
      'agencies.next': allow(staff, { effect: 'read' }),
      'agencies.previous': allow(staff, { effect: 'read' }),
      'agency.select': allow(staff, { effect: 'read', refs: { param: 'agency' } }),
    },
  },
  'agency-detail': {
    state: { agency: { name: text(), code: text(), address: text(), status: text(), collections: collection({ key: 'id', fields: { label: text() } }) } },
    events: { 'collection.select': allow(staff, { effect: 'read', refs: { param: 'collection' } }) },
  },
  'collection-detail': {
    state: { collection: { agency: text(), amount: money(), paid: money(), pending: money(), status: text() } },
    events: { 'collection.mark-collected': allow(staff) },
    messages: { collectionMarked: 'Collection marked as paid.' },
  },
});
