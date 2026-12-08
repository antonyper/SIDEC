import { Action, Collection, Field, Row, Stack, Status, Text, View } from '@luxel-framework/ui';

export default function Liquidations() {
  return <View title="Liquidations" dataClass="internal" as="div" className="workspace">
    <Stack as="header" className="workspace-header">
      <Row className="workspace-brand"><Text id="brand-mark" as="span" className="workspace-mark">SD</Text><Stack className="workspace-brand-copy"><Text id="brand-name" as="strong">SIDEC</Text><Text id="brand-description" as="span">Distribution and consignment</Text></Stack></Row>
      <Stack className="workspace-menu">
        <Row className="workspace-links">
          <Action id="nav-dashboard" event="nav.dashboard" status="result" className="nav-action">Overview</Action>
        <Row className="language-switch"><Action id="language-es" event="nav.language-es" status="result" className="language-es">Español</Action><Action id="language-en" event="nav.language-en" status="result" className="language-en">English</Action></Row>
          <Action id="nav-agencies" event="nav.agencies" status="result" className="nav-action">Agencies</Action>
          <Action id="nav-collections" event="nav.collections" status="result" className="nav-action">Collections</Action>
          <Action id="nav-products" event="nav.products" status="result" className="nav-action">Products</Action>
          <Action id="nav-guides" event="nav.guides" status="result" className="nav-action">Guides</Action>
          <Action id="nav-liquidations" event="nav.liquidations" status="result" className="nav-action nav-active">Liquidations</Action>
          <Action id="nav-inventory" event="nav.inventory" status="result" className="nav-action">Inventory</Action>
          <Collection id="report-links" bind="identity.reports" itemKey="id" maxItems={1} className="nav-report-links">
            {(item) => <Action event="nav.reports" param={item.id} status="result" className="nav-action">{item.label}</Action>}
          </Collection>
          <Stack className="workspace-account"><Text id="account-name" bind="identity.name" as="strong" /><Text id="account-role" bind="identity.role" as="span" /></Stack>
          <Action id="nav-logout" event="session.logout" status="result" className="nav-action nav-logout">Sign out</Action>
        </Row>
      </Stack>
    </Stack>
    <Row className="workspace-topbar"><Text id="topbar-context" as="span">SIDEC / Workspace</Text><Text id="topbar-title" as="strong">Liquidations</Text></Row>
    <Stack as="main" className="workspace-main agency-main">
      <Row className="guide-page-heading">
        <Text id="title" as="h1" className="workspace-title">Liquidations</Text>
        <Action id="new" event="liquidation.new" status="result" fields={[]} className="button">New liquidation</Action>
        <Action id="batch" event="liquidation.batch" status="result" fields={[]} className="button button-secondary">Liquidate by agency</Action>
      </Row>
      <Text id="intro" as="p" className="workspace-intro">Review settlements and returns.</Text>
      <Stack as="form" className="agency-filters catalog-filters"><Stack><Field name="query" label="Search by code or name" maxLength={80} autoComplete="off" /></Stack><Action id="search" event="liquidations.search" status="result" className="button agency-filter-action">Search</Action></Stack>
      <Row className="agency-register-meta"><Row><Text id="results-label">Liquidations</Text><Text bind="catalog.total" /></Row><Row><Text id="page-label">Page</Text><Text bind="catalog.page" /></Row></Row>
      <Stack as="table" className="agency-table catalog-table">
        <Stack as="thead"><Stack as="tr"><Text as="th" id="code-heading">Guide</Text><Text as="th" id="name-heading">Agency</Text><Text as="th" id="detail-heading">Date</Text><Text as="th" id="status-heading">Status</Text><Text as="th" id="details-heading">Details</Text></Stack></Stack>
        <Collection bind="catalog.items" itemKey="id" label="Liquidations" maxItems={30} as="tbody">{(item) => <Stack as="tr"><Text as="td" className="agency-code">{item.code}</Text><Text as="td" className="agency-name">{item.name}</Text><Text as="td">{item.detail}</Text><Text as="td">{item.status}</Text><Stack as="td"><Action event="liquidations.open" param={item.id} status="result" className="agency-open">Open</Action></Stack></Stack>}</Collection>
      </Stack>
      <Row className="agency-pager"><Action id="previous" event="liquidations.previous" status="result" className="button button-secondary">Previous page</Action><Action id="next" event="liquidations.next" status="result" className="button button-secondary">Next page</Action></Row>
      <Status id="result" className="status" />
    </Stack>
  </View>;
}
