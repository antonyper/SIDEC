import { Action, Collection, Row, Stack, Status, Text, View } from '@luxel-framework/ui';

export default function CollectionDetail() {
  return <View title="Collection" dataClass="confidential" as="div" className="workspace">
    <Stack as="header" className="workspace-header">
      <Row className="workspace-brand"><Text id="brand-mark" as="span" className="workspace-mark">SD</Text><Stack className="workspace-brand-copy"><Text id="brand-name" as="strong">SIDEC</Text><Text id="brand-description" as="span">Distribution and consignment</Text></Stack></Row>
      <Stack className="workspace-menu">
        <Row className="workspace-links">
          <Action id="nav-home" event="nav.dashboard" status="result" className="nav-action">Overview</Action>
        <Row className="language-switch"><Action id="language-es" event="nav.language-es" status="result" className="language-es">Español</Action><Action id="language-en" event="nav.language-en" status="result" className="language-en">English</Action></Row>
          <Action id="nav-agencies" event="nav.agencies" status="result" className="nav-action">Agencies</Action>
          <Action id="nav-collections" event="nav.collections" status="result" className="nav-action nav-active">Collections</Action>
          <Action id="nav-products" event="nav.products" status="result" className="nav-action">Products</Action>
          <Action id="nav-guides" event="nav.guides" status="result" className="nav-action">Guides</Action>
          <Action id="nav-liquidations" event="nav.liquidations" status="result" className="nav-action">Liquidations</Action>
          <Action id="nav-inventory" event="nav.inventory" status="result" className="nav-action">Inventory</Action>
          <Collection id="report-links" bind="identity.reports" itemKey="id" maxItems={1} className="nav-report-links">
            {(item) => <Action event="nav.reports" param={item.id} status="result" className="nav-action">{item.label}</Action>}
          </Collection>
          <Stack className="workspace-account"><Text id="account-name" bind="identity.name" as="strong" /><Text id="account-role" bind="identity.role" as="span" /></Stack>
          <Action id="nav-logout" event="session.logout" status="result" className="nav-action nav-logout">Sign out</Action>
        </Row>
      </Stack>
    </Stack>
    <Row className="workspace-topbar"><Text id="topbar-context" as="span">SIDEC / Workspace</Text><Text id="topbar-title" as="strong">Collection</Text></Row>
    <Stack as="main" className="workspace-main detail-main">
      <Text bind="collection.agency" as="h1" className="workspace-title" />
      <Text id="detail-kicker" as="p" className="workspace-intro">Collection balance and payment status</Text>
      <Stack as="section" className="detail-panel">
        <Stack className="detail-facts">
          <Stack className="detail-fact"><Text id="amount-label" as="span">Collection total</Text><Text bind="collection.amount" as="strong" /></Stack>
          <Stack className="detail-fact"><Text id="paid-label" as="span">Paid</Text><Text bind="collection.paid" as="strong" /></Stack>
          <Stack className="detail-fact"><Text id="pending-label" as="span">Outstanding</Text><Text bind="collection.pending" as="strong" /></Stack>
          <Stack className="detail-fact"><Text id="status-label" as="span">Status</Text><Text bind="collection.status" as="strong" /></Stack>
        </Stack>
        <Row className="detail-actions"><Action id="partial-payment" event="collection.payment-request" status="result" className="button">Record payment</Action><Action id="mark" event="collection.mark-collected" status="result" busyLabel="Recording…" className="button button-secondary">Mark as collected</Action></Row>
        <Status id="result" className="status" />
      </Stack>
    </Stack>
  </View>;
}
