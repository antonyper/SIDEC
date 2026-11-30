import { Action, Row, Stack, Status, Text, View } from '@aegis/ui';

export default function CollectionDetail() {
  return <View title="Collection" dataClass="confidential" as="div" className="workspace">
    <Stack as="header" className="workspace-header">
      <Row className="workspace-brand"><Text id="brand-mark" as="span" className="workspace-mark">SD</Text><Text id="brand-name" as="span">SIDEC</Text></Row>
      <Stack className="workspace-menu"><Text id="menu-label" as="p" className="menu-label">Pilot navigation</Text>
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
      <Text id="title" as="h1" className="workspace-title">Collection</Text>
      <Stack as="section" className="workspace-panel">
      <Text id="agency-label">Agency</Text><Text bind="collection.agency" as="p" />
      <Text bind="collection.amount" as="p" label="Total" />
      <Text bind="collection.paid" as="p" label="Paid" />
      <Text bind="collection.pending" as="p" label="Outstanding" />
      <Text id="status-label">Status</Text><Text bind="collection.status" as="p" />
      <Action id="mark" event="collection.mark-collected" status="result" busyLabel="Recording…" className="button">Mark as collected</Action>
      <Action id="partial-payment" event="collection.payment-request" status="result" className="button button-secondary">Record payment</Action>
      <Status id="result" className="status" />
      </Stack>
    </Stack>
  </View>;
}
