import { Action, Collection, Row, Stack, Status, Text, View } from '@luxel-framework/ui';

export default function AgencyDetail() {
  return <View title="Agency" dataClass="internal" as="div" className="workspace">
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
    <Row className="workspace-topbar"><Text id="topbar-context" as="span">SIDEC / Workspace</Text><Text id="topbar-title" as="strong">Agency</Text></Row>
    <Stack as="main" className="workspace-main detail-main">
      <Text bind="agency.name" as="h1" className="workspace-title" />
      <Row className="detail-kicker"><Text id="agency-record-label">Agency</Text><Text bind="agency.code" /></Row>
      <Stack as="section" className="detail-panel">
        <Stack className="detail-facts">
          <Stack className="detail-fact"><Text id="status-label" as="span">Status</Text><Text bind="agency.status" as="strong" /></Stack>
          <Stack className="detail-fact"><Text id="owner-label" as="span">Owner</Text><Text bind="agency.owner" as="strong" /></Stack>
          <Stack className="detail-fact"><Text id="agent-label" as="span">Agent</Text><Text bind="agency.agent" as="strong" /></Stack>
          <Stack className="detail-fact"><Text id="phone-label" as="span">Phone</Text><Text bind="agency.phone" as="strong" /></Stack>
          <Stack className="detail-fact detail-fact-wide"><Text id="address-label" as="span">Address</Text><Text bind="agency.address" as="strong" /></Stack>
        </Stack>
        <Row className="detail-actions">
          <Action id="edit-agency" event="agency.edit" status="result" className="button">Edit agency</Action>
          <Action id="change-agency-status" event="agency.change-status-request" status="result" className="button button-secondary">Change status</Action>
          <Action id="delete-agency" event="agency.delete-request" status="result" className="button button-danger">Delete agency</Action>
        </Row>
        <Status id="result" className="status" />
      </Stack>
      <Stack as="section" className="detail-related">
        <Text id="collections-title" as="h2">Collections</Text>
        <Collection bind="agency.collections" itemKey="id" label="Collections" maxItems={30} className="list">
          {(collection) => <Action event="collection.select" param={collection.id} status="result" className="list-item">{collection.label}</Action>}
        </Collection>
      </Stack>
    </Stack>
  </View>;
}
