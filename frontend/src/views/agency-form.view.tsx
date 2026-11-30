import { Action, Field, Row, Stack, Status, Text, View } from '@aegis/ui';

export default function AgencyForm() {
  return <View title="Agency form" dataClass="internal" as="div" className="workspace">
    <Stack as="header" className="workspace-header">
      <Row className="workspace-brand"><Text id="brand-mark" as="span" className="workspace-mark">SD</Text><Text id="brand-name" as="span">SIDEC</Text></Row>
      <Stack className="workspace-menu"><Text id="menu-label" as="p" className="menu-label">Navigation</Text>
        <Row className="workspace-links">
          <Action id="nav-home" event="nav.dashboard" status="result" className="nav-action">Overview</Action>
          <Action id="nav-agencies" event="nav.agencies" status="result" className="nav-action nav-active">Agencies</Action>
          <Action id="nav-collections" event="nav.collections" status="result" className="nav-action">Collections</Action>
          <Action id="nav-products" event="nav.products" status="result" className="nav-action">Products</Action>
          <Action id="nav-guides" event="nav.guides" status="result" className="nav-action">Guides</Action>
          <Action id="nav-liquidations" event="nav.liquidations" status="result" className="nav-action">Liquidations</Action>
          <Action id="nav-inventory" event="nav.inventory" status="result" className="nav-action">Inventory</Action>
          <Action id="nav-logout" event="session.logout" status="result" className="nav-action nav-logout">Sign out</Action>
        </Row>
      </Stack>
    </Stack>
    <Stack as="main" className="workspace-main agency-main">
      <Text bind="agencyForm.title" as="h1" className="workspace-title" />
      <Text bind="agencyForm.summary" as="p" className="workspace-intro" />
      <Stack as="form" className="workspace-panel agency-form">
        <Text id="form-heading" as="h2" className="agency-form-heading">Agency details</Text>
        <Stack className="agency-field agency-field-wide"><Field name="name" label="Agency name" maxLength={150} required autoComplete="off" /></Stack>
        <Stack className="agency-field"><Field name="owner" label="Owner" maxLength={150} autoComplete="off" /></Stack>
        <Stack className="agency-field"><Field name="agent" label="Agent" maxLength={150} autoComplete="off" /></Stack>
        <Stack className="agency-field"><Field name="phone" label="Phone" maxLength={20} autoComplete="tel" /></Stack>
        <Stack className="agency-field"><Field name="address" label="Address" maxLength={250} autoComplete="street-address" /></Stack>
        <Row className="controls agency-form-actions">
          <Action id="save" event="agency.save" status="result" busyLabel="Saving…" className="button">Save changes</Action>
          <Action id="cancel" event="agency.cancel" status="result" className="button button-secondary">Cancel</Action>
        </Row>
        <Status id="result" className="status agency-form-status" />
      </Stack>
    </Stack>
  </View>;
}
