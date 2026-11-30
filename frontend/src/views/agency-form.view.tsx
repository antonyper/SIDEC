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
    <Stack as="main" className="workspace-main">
      <Text bind="agencyForm.title" as="h1" className="workspace-title" />
      <Text bind="agencyForm.summary" as="p" className="workspace-intro" />
      <Stack as="form" className="workspace-panel form">
        <Field name="name" label="Name" maxLength={150} required autoComplete="off" />
        <Field name="owner" label="Owner" maxLength={150} autoComplete="off" />
        <Field name="agent" label="Agent" maxLength={150} autoComplete="off" />
        <Field name="phone" label="Phone" maxLength={20} autoComplete="off" />
        <Field name="address" label="Address" maxLength={250} autoComplete="off" />
        <Row className="controls">
          <Action id="save" event="agency.save" status="result" busyLabel="Saving…" className="button">Save agency</Action>
          <Action id="cancel" event="agency.cancel" status="result" className="button button-secondary">Cancel</Action>
        </Row>
        <Status id="result" className="status" />
      </Stack>
    </Stack>
  </View>;
}
