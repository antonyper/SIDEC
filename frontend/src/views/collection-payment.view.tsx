import { Action, Collection, Field, Row, Stack, Status, Text, View } from '@luxel-framework/ui';

export default function CollectionPayment() {
  return <View title="Record payment" dataClass="confidential" as="div" className="workspace">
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
    <Row className="workspace-topbar"><Text id="topbar-context" as="span">SIDEC / Workspace</Text><Text id="topbar-title" as="strong">Record payment</Text></Row>
    <Stack as="main" className="workspace-main detail-main">
      <Text id="title" as="h1" className="workspace-title">Record payment</Text>
      <Text bind="payment.agency" as="p" className="workspace-intro" />
      <Stack as="section" className="detail-panel payment-summary">
        <Stack className="detail-facts">
          <Stack className="detail-fact"><Text id="amount-label" as="span">Collection total</Text><Text bind="payment.amount" as="strong" /></Stack>
          <Stack className="detail-fact"><Text id="current-label" as="span">Currently paid</Text><Text bind="payment.current" as="strong" /></Stack>
          <Stack className="detail-fact"><Text id="status-label" as="span">Status</Text><Text bind="payment.status" as="strong" /></Stack>
        </Stack>
      </Stack>
      <Stack as="div" className="workspace-panel payment-form">
        <Text id="payment-heading" as="h2">Payment amount</Text>
        <Field name="paid" label="Total paid after this payment" type="decimal" required />
        <Row className="detail-actions"><Action id="save-payment" event="collection.payment" fields={['paid']} status="result" busyLabel="Saving…" className="button">Save payment</Action><Action id="cancel-payment" event="collection.cancel" status="result" className="button button-secondary">Cancel</Action></Row>
        <Status id="result" className="status" />
      </Stack>
    </Stack>
  </View>;
}
