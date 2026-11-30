import { Action, Collection, Field, Row, Select, Stack, Status, Text, View } from '@aegis/ui';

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
      <Text id="intro" as="p" className="workspace-intro">Search and review the agencies visible to your account.</Text>
        <Stack as="form" className="collection-filters workspace-panel">
          <Field name="query" label="Name, code, owner, or agent" maxLength={80} autoComplete="off" />
          <Select name="status" label="Status" options="agencies.statuses" />
          <Action id="search" event="agencies.search" status="result" className="button">Apply filters</Action>
        </Stack>
        <Row className="meta"><Text id="results-label">Results:</Text><Text bind="agencies.total" /><Text id="page-label">Page:</Text><Text bind="agencies.page" /></Row>
        <Action id="new-agency" event="agency.new" status="result" className="button">New agency</Action>
        <Stack as="table" className="data-table">
            <Stack as="thead"><Stack as="tr">
              <Text as="th" id="code-heading">Code</Text>
              <Text as="th" id="name-heading">Name</Text>
              <Text as="th" id="owner-heading">Owner</Text>
              <Text as="th" id="agent-heading">Agent</Text>
              <Text as="th" id="phone-heading">Phone</Text>
              <Text as="th" id="status-heading">Status</Text>
              <Text as="th" id="actions-heading">Actions</Text>
            </Stack></Stack>
            <Collection bind="agencies.items" itemKey="id" label="Agencies" maxItems={30} as="tbody">
              {(agency) => <Stack as="tr">
                <Text as="td">{agency.code}</Text>
                <Text as="td">{agency.name}</Text>
                <Text as="td">{agency.owner}</Text>
                <Text as="td">{agency.agent}</Text>
                <Text as="td">{agency.phone}</Text>
                <Text as="td">{agency.status}</Text>
                <Stack as="td"><Action event="agency.select" param={agency.id} status="result" className="button button-secondary">Open</Action></Stack>
              </Stack>}
            </Collection>
        </Stack>
        <Row className="controls">
          <Action id="previous" event="agencies.previous" status="result" className="button button-secondary">Previous page</Action>
          <Action id="next" event="agencies.next" status="result" className="button button-secondary">Next page</Action>
        </Row>
        <Status id="result" className="status" />
    </Stack>
  </View>;
}
