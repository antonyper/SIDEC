import { Action, Collection, Field, Row, Stack, Status, Text, View } from '@aegis/ui';

export default function Liquidations() {
  return <View title="Liquidations" dataClass="internal" as="div" className="workspace">
    <Stack as="header" className="workspace-header">
      <Row className="workspace-brand"><Text id="brand-mark" as="span" className="workspace-mark">SD</Text><Text id="brand-name" as="span">SIDEC</Text></Row>
      <Stack className="workspace-menu"><Text id="menu-label" as="p" className="menu-label">Navigation</Text>
        <Row className="workspace-links">
          <Action id="nav-dashboard" event="nav.dashboard" status="result" className="nav-action">Overview</Action>
          <Action id="nav-agencies" event="nav.agencies" status="result" className="nav-action">Agencies</Action>
          <Action id="nav-collections" event="nav.collections" status="result" className="nav-action">Collections</Action>
          <Action id="nav-products" event="nav.products" status="result" className="nav-action">Products</Action>
          <Action id="nav-guides" event="nav.guides" status="result" className="nav-action">Guides</Action>
          <Action id="nav-liquidations" event="nav.liquidations" status="result" className="nav-action nav-active">Liquidations</Action>
          <Action id="nav-inventory" event="nav.inventory" status="result" className="nav-action">Inventory</Action>
          <Action id="nav-logout" event="session.logout" status="result" className="nav-action nav-logout">Sign out</Action>
        </Row>
      </Stack>
    </Stack>
    <Stack as="main" className="workspace-main">
      <Text id="title" as="h1" className="workspace-title">Liquidations</Text>
      <Text id="intro" as="p" className="workspace-intro">Review liquidations visible to your account.</Text>
      <Stack as="section" className="workspace-panel">
        <Stack as="form" className="form">
          <Field name="query" label="Search by code or name" maxLength={80} autoComplete="off" />
          <Action id="search" event="liquidations.search" status="result" className="button">Search</Action>
        </Stack>
        <Row className="meta"><Text id="results-label">Results:</Text><Text bind="catalog.total" /><Text id="page-label">Page:</Text><Text bind="catalog.page" /></Row>
        <Collection bind="catalog.items" itemKey="id" label="Liquidations" maxItems={30} className="list">
          {(item) => <Text as="p" className="catalog-item">{item.label}</Text>}
        </Collection>
        <Row className="controls">
          <Action id="previous" event="liquidations.previous" status="result" className="button button-secondary">Previous page</Action>
          <Action id="next" event="liquidations.next" status="result" className="button button-secondary">Next page</Action>
        </Row>
        <Status id="result" className="status" />
      </Stack>
    </Stack>
  </View>;
}
