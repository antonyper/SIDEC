import { Action, Row, Stack, Status, Text, View } from '@aegis/ui';

export default function Dashboard() {
  return <View title="Overview" dataClass="internal" as="div" className="workspace">
    <Stack as="header" className="workspace-header">
      <Row className="workspace-brand"><Text id="brand-mark" as="span" className="workspace-mark">SD</Text><Text id="brand-name" as="span">SIDEC</Text></Row>
      <Stack className="workspace-menu"><Text id="menu-label" as="p" className="menu-label">Pilot navigation</Text>
        <Row className="workspace-links">
          <Action id="nav-home" event="nav.dashboard" status="result" className="nav-action nav-active">Overview</Action>
          <Action id="nav-agencies" event="nav.agencies" status="result" className="nav-action">Agencies</Action>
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
      <Text id="title" as="h1" className="workspace-title">Operations overview</Text>
      <Text id="intro" as="p" className="workspace-intro">Current records visible to your account.</Text>
      <Stack as="section" className="overview-sheet">
        <Text id="snapshot-title" as="h2" className="sheet-heading">Distribution at a glance</Text>
        <Row className="metric-grid">
          <Stack className="metric"><Text bind="dashboard.agencies" as="p" className="metric-value" /><Text id="agency-caption" as="p" className="metric-label">Agencies</Text></Stack>
          <Stack className="metric"><Text bind="dashboard.guides" as="p" className="metric-value" /><Text id="guide-caption" as="p" className="metric-label">Guides</Text></Stack>
          <Stack className="metric"><Text bind="dashboard.collections" as="p" className="metric-value" /><Text id="collection-caption" as="p" className="metric-label">Collections</Text></Stack>
          <Stack className="metric"><Text bind="dashboard.pending" as="p" className="metric-value" /><Text id="pending-caption" as="p" className="metric-label">Pending collections</Text></Stack>
        </Row>
        <Row className="outstanding-row"><Text id="outstanding-caption" as="p">Outstanding balance</Text><Text bind="dashboard.outstanding" as="p" className="outstanding-value" /></Row>
      </Stack>
      <Stack as="section" className="pilot-note">
        <Text id="pilot-title" as="h2">Available in this pilot</Text>
        <Text id="pilot-copy" as="p">Browse agencies, collections, products, guides, liquidations, and inventory. Open a collection to record its remaining balance as paid.</Text>
        <Text id="pending-title" as="h2">Still being migrated</Text>
        <Text id="pending-copy" as="p">Editing products, guides, liquidations, and inventory, plus users, reports, and partial payments, are still being migrated.</Text>
      </Stack>
      <Status id="result" className="status" />
    </Stack>
  </View>;
}
