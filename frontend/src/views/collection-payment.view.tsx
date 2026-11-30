import { Action, Field, Row, Stack, Status, Text, View } from '@aegis/ui';

export default function CollectionPayment() {
  return <View title="Record payment" dataClass="confidential" as="div" className="workspace">
    <Stack as="header" className="workspace-header">
      <Row className="workspace-brand"><Text id="brand-mark" as="span" className="workspace-mark">SD</Text><Text id="brand-name" as="span">SIDEC</Text></Row>
      <Stack className="workspace-menu"><Text id="menu-label" as="p" className="menu-label">Navigation</Text>
        <Row className="workspace-links">
          <Action id="nav-home" event="nav.dashboard" status="result" className="nav-action">Overview</Action>
          <Action id="nav-agencies" event="nav.agencies" status="result" className="nav-action">Agencies</Action>
          <Action id="nav-collections" event="nav.collections" status="result" className="nav-action nav-active">Collections</Action>
          <Action id="nav-products" event="nav.products" status="result" className="nav-action">Products</Action>
          <Action id="nav-guides" event="nav.guides" status="result" className="nav-action">Guides</Action>
          <Action id="nav-liquidations" event="nav.liquidations" status="result" className="nav-action">Liquidations</Action>
          <Action id="nav-inventory" event="nav.inventory" status="result" className="nav-action">Inventory</Action>
          <Action id="nav-logout" event="session.logout" status="result" className="nav-action nav-logout">Sign out</Action>
        </Row>
      </Stack>
    </Stack>
    <Stack as="main" className="workspace-main">
      <Text id="title" as="h1" className="workspace-title">Record payment</Text>
      <Stack as="section" className="workspace-panel">
        <Text id="agency-label">Agency</Text><Text bind="payment.agency" as="p" />
        <Text bind="payment.amount" as="p" label="Collection total" />
        <Text bind="payment.current" as="p" label="Currently paid" />
        <Text id="status-label">Status</Text><Text bind="payment.status" as="p" />
        <Field name="paid" label="Total paid after this payment" type="decimal" required />
        <Row className="controls">
          <Action id="save-payment" event="collection.payment" status="result" busyLabel="Saving…" className="button">Save payment</Action>
          <Action id="cancel-payment" event="collection.cancel" status="result" className="button button-secondary">Cancel</Action>
        </Row>
        <Status id="result" className="status" />
      </Stack>
    </Stack>
  </View>;
}
