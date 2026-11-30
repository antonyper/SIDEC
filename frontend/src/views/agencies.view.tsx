import { Action, Collection, Field, Row, Stack, Status, Text, View } from '@aegis/ui';

export default function Agencies() {
  return <View title="Agencies" dataClass="internal" as="div" className="workspace">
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
      <Text id="title" as="h1" className="workspace-title">Agencies</Text>
      <Text id="intro" as="p" className="workspace-intro">Search the agencies visible to your account.</Text>
      <Stack as="section" className="workspace-panel">
      <Stack as="form" className="form">
        <Field name="query" label="Search by name or code" maxLength={80} />
        <Action id="search" event="agencies.search" status="result" className="button">Search</Action>
      </Stack>
      <Row className="meta"><Text id="results-label">Results:</Text><Text bind="agencies.total" /><Text id="page-label">Page:</Text><Text bind="agencies.page" /></Row>
      <Collection bind="agencies.items" itemKey="id" label="Agencies" maxItems={30} className="list">
        {(agency) => <Action event="agency.select" param={agency.id} status="result" className="list-item">{agency.label}</Action>}
      </Collection>
      <Row className="controls">
        <Action id="previous" event="agencies.previous" status="result" className="button">Previous page</Action>
        <Action id="next" event="agencies.next" status="result" className="button">Next page</Action>
      </Row>
      <Status id="result" className="status" />
      </Stack>
    </Stack>
  </View>;
}
