import { Action, Collection, Field, Row, Select, Stack, Status, Text, View } from '@luxel-framework/ui';

export default function Agencies() {
  return <View title="Agencies" dataClass="internal" as="div" className="workspace">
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
    <Row className="workspace-topbar"><Text id="topbar-context" as="span">SIDEC / Workspace</Text><Text id="topbar-title" as="strong">Agencies</Text></Row>
    <Stack as="main" className="workspace-main agency-main">
      <Row className="agency-page-heading">
        <Stack className="agency-heading-copy">
          <Text id="title" as="h1" className="workspace-title">Agencies</Text>
          <Text id="intro" as="p" className="workspace-intro">Manage agency contacts and assignments.</Text>
        </Stack>
        <Action id="new-agency" event="agency.new" status="result" className="button agency-create">New agency</Action>
      </Row>
      <Stack as="form" className="agency-filters">
        <Stack className="agency-filter-query"><Field name="query" label="Search agencies" maxLength={80} autoComplete="off" /></Stack>
        <Stack className="agency-filter-status"><Select name="status" label="Status" options="agencies.statuses" /></Stack>
        <Action id="search" event="agencies.search" status="result" className="button agency-filter-action">Apply filters</Action>
      </Stack>
      <Row className="agency-register-meta">
        <Row><Text id="results-label">Agencies</Text><Text bind="agencies.total" /></Row>
        <Row><Text id="page-label">Page</Text><Text bind="agencies.page" /></Row>
      </Row>
      <Stack as="table" className="agency-table">
        <Stack as="thead"><Stack as="tr">
          <Text as="th" id="code-heading">Code</Text>
          <Text as="th" id="name-heading">Agency</Text>
          <Text as="th" id="owner-heading">Owner</Text>
          <Text as="th" id="agent-heading">Agent</Text>
          <Text as="th" id="phone-heading">Phone</Text>
          <Text as="th" id="status-heading">Status</Text>
          <Text as="th" id="actions-heading">Details</Text>
        </Stack></Stack>
        <Collection bind="agencies.items" itemKey="id" label="Agencies" maxItems={30} as="tbody">
          {(agency) => <Stack as="tr">
            <Text as="td" className="agency-code">{agency.code}</Text>
            <Text as="td" className="agency-name">{agency.name}</Text>
            <Text as="td">{agency.owner}</Text>
            <Text as="td">{agency.agent}</Text>
            <Text as="td">{agency.phone}</Text>
            <Stack as="td"><Text as="span" state={agency.statusState} stateClasses={{ active: 'badge badge-ok', inactive: 'badge badge-off' }}>{agency.statusLabel}</Text></Stack>
            <Stack as="td"><Action event="agency.select" param={agency.id} status="result" className="agency-open">Open</Action></Stack>
          </Stack>}
        </Collection>
      </Stack>
      <Row className="agency-pager">
        <Action id="previous" event="agencies.previous" status="result" className="button button-secondary">Previous page</Action>
        <Action id="next" event="agencies.next" status="result" className="button button-secondary">Next page</Action>
      </Row>
      <Status id="result" className="status" />
    </Stack>
  </View>;
}
