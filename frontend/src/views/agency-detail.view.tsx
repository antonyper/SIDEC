import { Action, Collection, Row, Stack, Status, Text, View } from '@aegis/ui';

export default function AgencyDetail() {
  return <View title="Agency" dataClass="internal" as="div" className="workspace">
    <Stack as="header" className="workspace-header">
      <Row className="workspace-brand"><Text id="brand-mark" as="span" className="workspace-mark">SD</Text><Text id="brand-name" as="span">SIDEC</Text></Row>
      <Stack className="workspace-menu"><Text id="menu-label" as="p" className="menu-label">Pilot navigation</Text>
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
      <Text bind="agency.name" as="h1" className="workspace-title" />
      <Stack as="section" className="workspace-panel">
      <Text id="code-label">Code</Text><Text bind="agency.code" as="p" />
      <Text id="address-label">Address</Text><Text bind="agency.address" as="p" />
      <Text id="owner-label">Owner</Text><Text bind="agency.owner" as="p" />
      <Text id="agent-label">Agent</Text><Text bind="agency.agent" as="p" />
      <Text id="phone-label">Phone</Text><Text bind="agency.phone" as="p" />
      <Text id="status-label">Status</Text><Text bind="agency.status" as="p" />
      <Row className="controls">
        <Action id="edit-agency" event="agency.edit" status="result" className="button">Edit agency</Action>
        <Action id="change-agency-status" event="agency.change-status-request" status="result" className="button button-secondary">Change status</Action>
        <Action id="delete-agency" event="agency.delete-request" status="result" className="button button-danger">Delete agency</Action>
      </Row>
      <Text id="collections-title" as="h2">Collections</Text>
      <Collection bind="agency.collections" itemKey="id" label="Collections" maxItems={30} className="list">
        {(collection) => <Action event="collection.select" param={collection.id} status="result" className="list-item">{collection.label}</Action>}
      </Collection>
      <Status id="result" className="status" />
      </Stack>
    </Stack>
  </View>;
}
