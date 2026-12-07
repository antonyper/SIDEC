import { Action, Collection, Field, Row, Stack, Status, Text, View } from '@luxel-framework/ui';

export default function AgencyForm() {
  return <View title="Agency form" dataClass="internal" as="div" className="workspace">
    <Stack as="header" className="workspace-header">
      <Row className="workspace-brand"><Text id="brand-mark" as="span" className="workspace-mark">SD</Text><Stack className="workspace-brand-copy"><Text id="brand-name" as="strong">SIDEC</Text><Text id="brand-description" as="span">Distribution and consignment</Text></Stack></Row>
      <Stack className="workspace-menu">
        <Row className="workspace-links">
          <Action id="nav-home" event="nav.dashboard" status="result" className="nav-action">Overview</Action>
        <Row className="language-switch"><Action id="language-es" event="nav.language-es" status="result" className="language-es">Español</Action><Action id="language-en" event="nav.language-en" status="result" className="language-en">English</Action></Row>
          <Action id="nav-agencies" event="nav.agencies" status="result" className="nav-action nav-active">Agencies</Action>
          <Action id="nav-collections" event="nav.collections" status="result" className="nav-action">Collections</Action>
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
    <Row className="workspace-topbar"><Text id="topbar-context" as="span">SIDEC / Workspace</Text><Text id="topbar-title" as="strong">Agency form</Text></Row>
    <Stack as="main" className="workspace-main agency-main">
      <Text bind="agencyForm.title" as="h1" className="workspace-title" />
      <Text bind="agencyForm.summary" as="p" className="workspace-intro" />
      <Stack as="div" className="workspace-panel agency-form">
        <Text id="form-heading" as="h2" className="agency-form-heading">Agency details</Text>
        <Stack className="agency-field agency-field-wide"><Field name="name" label="Agency name" maxLength={150} required autoComplete="off" /></Stack>
        <Stack className="agency-field"><Field name="owner" label="Owner" maxLength={150} autoComplete="off" /></Stack>
        <Stack className="agency-field"><Field name="agent" label="Agent" maxLength={150} autoComplete="off" /></Stack>
        <Stack className="agency-field"><Field name="phone" label="Phone" maxLength={20} /></Stack>
        <Stack className="agency-field"><Field name="address" label="Address" maxLength={250} /></Stack>
        <Row className="controls agency-form-actions">
          <Action id="save" event="agency.save" fields={['name', 'owner', 'agent', 'phone', 'address']} status="result" busyLabel="Saving…" className="button">Save changes</Action>
          <Action id="cancel" event="agency.cancel" status="result" className="button button-secondary">Cancel</Action>
        </Row>
        <Status id="result" className="status agency-form-status" />
      </Stack>
    </Stack>
  </View>;
}
