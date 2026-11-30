import { Action, Collection, Field, Row, Select, Stack, Status, Text, View } from '@aegis/ui';

export default function Collections() {
  return <View title="Collections" dataClass="internal" as="div" className="workspace">
    <Stack as="header" className="workspace-header">
      <Row className="workspace-brand"><Text id="brand-mark" as="span" className="workspace-mark">SD</Text><Text id="brand-name" as="span">SIDEC</Text></Row>
      <Stack className="workspace-menu"><Text id="menu-label" as="p" className="menu-label">Pilot navigation</Text>
        <Row className="workspace-links">
          <Action id="nav-home" event="nav.dashboard" status="result" className="nav-action">Overview</Action>
          <Action id="nav-agencies" event="nav.agencies" status="result" className="nav-action">Agencies</Action>
          <Action id="nav-collections" event="nav.collections" status="result" className="nav-action nav-active">Collections</Action>
          <Action id="nav-products" event="nav.products" status="result" className="nav-action">Products</Action>
          <Action id="nav-guides" event="nav.guides" status="result" className="nav-action">Guides</Action>
          <Action id="nav-liquidations" event="nav.liquidations" status="result" className="nav-action">Liquidations</Action>
          <Action id="nav-inventory" event="nav.inventory" status="result" className="nav-action">Inventory</Action>
          <Action id="nav-logout" event="session.logout" status="result" className="nav-action nav-logout">Sign out</Action>
        </Row>
      </Stack>
    </Stack>
    <Stack as="main" className="workspace-main">
      <Text id="title" as="h1" className="workspace-title">Collections</Text>
      <Text id="intro" as="p" className="workspace-intro">Find a collection and review its outstanding balance.</Text>
      <Stack as="section" className="workspace-panel">
        <Stack as="form" className="collection-filters">
          <Field name="query" label="Agency or guide" maxLength={80} autoComplete="off" />
          <Select name="status" label="Status" options="collectionList.statuses" />
          <Select name="sort" label="Sort by" options="collectionList.sorts" />
          <Action id="search" event="collections.search" status="result" className="button">Apply filters</Action>
        </Stack>
        <Row className="collection-summary"><Text id="results-label">Results</Text><Text bind="collectionList.total" /><Text id="page-label">Page</Text><Text bind="collectionList.page" /></Row>
        <Row className="collection-balance"><Text id="balance-label">Outstanding in these results</Text><Text id="pending-total" bind="collectionList.pendingTotal" /></Row>
        <Collection bind="collectionList.items" itemKey="id" label="Collections" maxItems={30} className="list">
          {(collection) => <Action event="collection.open" param={collection.id} status="result" className="list-item">{collection.label}</Action>}
        </Collection>
        <Row className="controls">
          <Action id="previous" event="collections.previous" status="result" className="button button-secondary">Previous page</Action>
          <Action id="next" event="collections.next" status="result" className="button button-secondary">Next page</Action>
        </Row>
        <Status id="result" className="status" />
      </Stack>
    </Stack>
  </View>;
}
