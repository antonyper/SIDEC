import { Action, Collection, Field, Row, Select, Stack, Status, Text, View } from '@luxel-framework/ui';

export default function MovementForm() {
  return <View title="Inventory movement" dataClass="internal" as="div" className="workspace">
    <Stack as="header" className="workspace-header"><Row className="workspace-brand"><Text id="brand-mark" as="span" className="workspace-mark">SD</Text><Stack className="workspace-brand-copy"><Text id="brand-name" as="strong">SIDEC</Text><Text id="brand-description" as="span">Distribution and consignment</Text></Stack></Row>
      <Stack className="workspace-menu"><Row className="workspace-links">
        <Action id="nav-home" event="nav.dashboard" status="result" className="nav-action">Overview</Action>
        <Row className="language-switch"><Action id="language-es" event="nav.language-es" status="result" className="language-es">Español</Action><Action id="language-en" event="nav.language-en" status="result" className="language-en">English</Action></Row>
        <Action id="nav-agencies" event="nav.agencies" status="result" className="nav-action">Agencies</Action>
        <Action id="nav-collections" event="nav.collections" status="result" className="nav-action">Collections</Action>
        <Action id="nav-products" event="nav.products" status="result" className="nav-action">Products</Action>
        <Action id="nav-guides" event="nav.guides" status="result" className="nav-action">Guides</Action>
        <Action id="nav-liquidations" event="nav.liquidations" status="result" className="nav-action">Liquidations</Action>
        <Action id="nav-inventory" event="nav.inventory" status="result" className="nav-action nav-active">Inventory</Action>
        <Collection id="report-links" bind="identity.reports" itemKey="id" maxItems={1} className="nav-report-links">
            {(item) => <Action event="nav.reports" param={item.id} status="result" className="nav-action">{item.label}</Action>}
          </Collection>
        <Stack className="workspace-account"><Text id="account-name" bind="identity.name" as="strong" /><Text id="account-role" bind="identity.role" as="span" /></Stack>
        <Action id="nav-logout" event="session.logout" status="result" className="nav-action nav-logout">Sign out</Action>
      </Row></Stack>
    </Stack>
    <Row className="workspace-topbar"><Text id="topbar-context" as="span">SIDEC / Inventory</Text><Text id="topbar-title" as="strong">Manual movement</Text></Row>
    <Stack as="main" className="workspace-main agency-main"><Text bind="movement.title" as="h1" className="workspace-title" />
      <Row className="detail-kicker"><Text id="product-label">Product ID</Text><Text bind="movement.product" /></Row>
      <Stack as="div" className="workspace-panel agency-form">
        <Text id="form-heading" as="h2" className="agency-form-heading">Movement details</Text>
        <Stack className="agency-field"><Select name="type" label="Movement type" options="movement.types" required /></Stack>
        <Stack className="agency-field"><Field name="quantity" label="Quantity" type="decimal" required /></Stack>
        <Stack className="agency-field"><Field name="date" label="Date" type="date" required /></Stack>
        <Stack className="agency-field"><Field name="notes" label="Notes" maxLength={500} /></Stack>
        <Row className="controls agency-form-actions"><Action id="save" event="inventory.movement-save" fields={['type', 'quantity', 'date', 'notes']} status="result" busyLabel="Saving…" className="button">Save movement</Action><Action id="cancel" event="inventory.movement-cancel" fields={[]} status="result" className="button button-secondary">Cancel</Action></Row>
        <Status id="result" className="status" />
      </Stack>
    </Stack>
  </View>;
}
