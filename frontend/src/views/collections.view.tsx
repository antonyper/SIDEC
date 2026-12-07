import { Action, Collection, Field, Row, Select, Stack, Status, Text, View } from '@luxel-framework/ui';

export default function Collections() {
  return <View title="Collections" dataClass="internal" as="div" className="workspace">
    <Stack as="header" className="workspace-header">
      <Row className="workspace-brand"><Text id="brand-mark" as="span" className="workspace-mark">SD</Text><Stack className="workspace-brand-copy"><Text id="brand-name" as="strong">SIDEC</Text><Text id="brand-description" as="span">Distribution and consignment</Text></Stack></Row>
      <Stack className="workspace-menu">
        <Row className="workspace-links">
          <Action id="nav-home" event="nav.dashboard" status="result" className="nav-action">Overview</Action>
        <Row className="language-switch"><Action id="language-es" event="nav.language-es" status="result" className="language-es">Español</Action><Action id="language-en" event="nav.language-en" status="result" className="language-en">English</Action></Row>
          <Action id="nav-agencies" event="nav.agencies" status="result" className="nav-action">Agencies</Action>
          <Action id="nav-collections" event="nav.collections" status="result" className="nav-action nav-active">Collections</Action>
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
    <Row className="workspace-topbar"><Text id="topbar-context" as="span">SIDEC / Workspace</Text><Text id="topbar-title" as="strong">Collections</Text></Row>
    <Stack as="main" className="workspace-main agency-main">
      <Text id="title" as="h1" className="workspace-title">Collections</Text>
      <Text id="intro" as="p" className="workspace-intro">Track balances and record payments.</Text>
      <Stack as="form" className="agency-filters collections-filters">
        <Stack><Field name="query" label="Agency or guide" maxLength={80} autoComplete="off" /></Stack>
        <Stack><Select name="status" label="Status" options="collectionList.statuses" /></Stack>
        <Stack><Select name="sort" label="Sort by" options="collectionList.sorts" /></Stack>
        <Action id="search" event="collections.search" status="result" className="button agency-filter-action">Apply filters</Action>
      </Stack>
      <Row className="collections-overview">
        <Row className="agency-register-meta"><Row><Text id="results-label">Collections</Text><Text bind="collectionList.total" /></Row><Row><Text id="page-label">Page</Text><Text bind="collectionList.page" /></Row></Row>
        <Row className="collections-due"><Text id="balance-label">Outstanding in results</Text><Text id="pending-total" bind="collectionList.pendingTotal" as="strong" /></Row>
      </Row>
      <Stack as="table" className="agency-table collections-table">
        <Stack as="thead"><Stack as="tr"><Text as="th" id="guide-heading">Guide</Text><Text as="th" id="agency-heading">Agency</Text><Text as="th" id="status-heading">Status</Text><Text as="th" id="amount-heading">Amount</Text><Text as="th" id="paid-heading">Paid</Text><Text as="th" id="pending-heading">Outstanding</Text><Text as="th" id="details-heading">Details</Text></Stack></Stack>
        <Collection bind="collectionList.items" itemKey="id" label="Collections" maxItems={30} as="tbody">
          {(collection) => <Stack as="tr"><Text as="td" className="agency-code">{collection.guide}</Text><Text as="td" className="agency-name">{collection.agency}</Text><Text as="td">{collection.status}</Text><Text as="td" className="product-price">{collection.amount}</Text><Text as="td" className="product-price">{collection.paid}</Text><Text as="td" className="product-price">{collection.pending}</Text><Stack as="td"><Action event="collection.open" param={collection.id} status="result" className="agency-open">Open</Action></Stack></Stack>}
        </Collection>
      </Stack>
      <Row className="agency-pager"><Action id="previous" event="collections.previous" status="result" className="button button-secondary">Previous page</Action><Action id="next" event="collections.next" status="result" className="button button-secondary">Next page</Action></Row>
      <Status id="result" className="status" />
    </Stack>
  </View>;
}
