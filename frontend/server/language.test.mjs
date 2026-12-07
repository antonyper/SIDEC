import assert from 'node:assert/strict';
import test from 'node:test';
import { languageOf, localizedView } from './language.mjs';
import { localizeConfirmation, localizeError, localizeFlowText, localizeState } from './translations.mjs';

process.env.LUXEL_SESSION_DELEGATE_SECRET = 'test-secret-with-at-least-thirty-two-characters';
const { createSession, views } = await import('./bindings.mjs');

test('language preference selects the matching Luxel view and preserves a guide draft', async () => {
  assert.equal(languageOf('sidec_lang=en; session=x'), 'en');
  assert.equal(languageOf('session=x'), 'es');
  assert.equal(localizedView('guide-form', 'es'), 'guide-form-es');
  const session = createSession(1, 'admin');
  session.guideDraft = { number: 'G000001', lines: [] };
  const guide = views.find((view) => view.viewId === 'guide-form');
  const switched = await guide.handleEvent(session, { event: 'nav.language-en', stateVersion: 3 });
  assert.equal(switched.navigate, 'guide-form');
  assert.match(switched.setCookies[0], /sidec_lang=en/);
  assert.equal(session.lang, 'en');
  assert.equal(session.guideDraft.number, 'G000001');
  const spanish = await guide.handleEvent(session, { event: 'nav.language-es', stateVersion: 3 });
  assert.equal(spanish.navigate, 'guide-form-es');
  assert.equal(session.lang, 'es');
  for (const view of ['guide-edit', 'liquidation-form', 'record-confirm', 'collection-dashboard'])
    assert.ok(views.some((adapter) => adapter.viewId === `${view}-es`));
  const login = views.find((view) => view.viewId === 'login-es');
  const { stateVersion } = await login.load(null);
  const anonymous = await login.handleEvent(null, {
    event: 'nav.language-en', eventId: 'login-language-1', stateVersion, payload: {},
  });
  assert.equal(anonymous.navigate, 'login');
});

test('server labels translate while agency and product names remain data', () => {
  const source = { 'agencies.items': [{ id: '1', name: 'Active', status: 'ACTIVO' }],
    'guideForm.products': [{ key: '2', label: 'Guide' }],
    'catalog.statuses': [{ key: 'ALL', label: 'All statuses' }] };
  const result = localizeState(source, 'es');
  assert.equal(result['agencies.items'][0].name, 'Active');
  assert.equal(result['agencies.items'][0].status, 'Activo');
  assert.equal(result['guideForm.products'][0].label, 'Guide');
  assert.equal(result['catalog.statuses'][0].label, 'Todos los estados');
  const record = localizeState({
    'record.title': 'Guide',
    'record.items': [{ id: '1', label: 'Gestión', detail: '3 delivered · S/ 4.00 · 20% collection · S/ 12.00 value' }],
  }, 'es');
  assert.match(record['record.items'][0].detail, /entregados/);
  assert.equal(record['record.items'][0].label, 'Gestión');
  assert.equal(record['record.title'], 'Guide');
});

test('flow labels, confirmations, and REST errors use the selected language', () => {
  assert.equal(localizeConfirmation('Annul guide', 'Guide G000001', 'es'), '¿Anular la guía G000001?');
  assert.equal(localizeConfirmation('Annul liquidation', 'Liquidation #7', 'es'), '¿Anular la liquidación #7?');
  assert.equal(localizeFlowText('2026-01', 'es'), 'Ene 2026');
  assert.equal(localizeError('Download PDF', 'es'), 'Descargar PDF');
  const error = 'El pago a cuenta no puede ser mayor al monto de la liquidación.';
  assert.equal(localizeError(error, 'es'), error);
  assert.equal(localizeError(error, 'en'), 'Payment on account cannot exceed the liquidation total.');
});
