import { Action, Collection, Row, Stack, Status, Text, View } from '@luxel-framework/ui';

export default function Dashboard() {
  return <View title="Overview" dataClass="internal" as="div" className="workspace">
    <Stack className="entry-shutter" />
    <Status id="entry-indicator" className="entry-signal" successClassName="entry-active" />
    <Stack as="header" className="workspace-header">
      <Row className="workspace-brand"><Text id="brand-mark" as="span" className="workspace-mark">SD</Text><Stack className="workspace-brand-copy"><Text id="brand-name" as="strong">SIDEC</Text><Text id="brand-description" as="span">Distribution and consignment</Text></Stack></Row>
      <Stack className="workspace-menu">
        <Row className="workspace-links">
          <Action id="nav-home" event="nav.dashboard" status="result" className="nav-action nav-active">Overview</Action>
        <Row className="language-switch"><Action id="language-es" event="nav.language-es" status="result" className="language-es">Español</Action><Action id="language-en" event="nav.language-en" status="result" className="language-en">English</Action></Row>
          <Action id="nav-agencies" event="nav.agencies" status="result" className="nav-action">Agencies</Action>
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
    <Row className="workspace-topbar"><Text id="topbar-context" as="span">SIDEC / Workspace</Text><Text id="topbar-title" as="strong">Overview</Text></Row>
    <Stack as="main" className="workspace-main dashboard-main">
      <Stack className="dashboard-intro">
        <Text id="title" as="h1" className="workspace-title">Distribution desk</Text>
        <Text id="intro" as="p" className="workspace-intro">Your dispatches, settlements, and collections in one place.</Text>
      </Stack>
      <Stack as="section" className="dashboard-board">
        <Stack className="dashboard-balance">
          <Text id="balance-title" as="h2">Balance to collect</Text>
          <Text bind="dashboard.outstanding" as="p" className="dashboard-balance-value" />
          <Row className="dashboard-pending"><Text id="pending-label" as="span">Collections awaiting payment</Text><Text bind="dashboard.pending" as="strong" /></Row>
          <Action id="review-collections" event="nav.collections" status="result" className="dashboard-primary-action">Review collections</Action>
        </Stack>
        <Stack className="dashboard-snapshot">
          <Text id="network-title" as="h2">Across your network</Text>
          <Row className="dashboard-snapshot-row"><Text id="agencies-label">Agencies</Text><Text bind="dashboard.agencies" as="strong" /></Row>
          <Row className="dashboard-snapshot-row"><Text id="guides-label">Guides</Text><Text bind="dashboard.guides" as="strong" /></Row>
          <Row className="dashboard-snapshot-row"><Text id="collections-label">Collections</Text><Text bind="dashboard.collections" as="strong" /></Row>
        </Stack>
      </Stack>
      <Stack as="section" className="dashboard-section">
        <Row className="dashboard-section-heading">
          <Text id="workflow-title" as="h2">Follow the work</Text>
          <Text id="workflow-intro" as="p">From delivery to payment</Text>
        </Row>
        <Row className="dashboard-flow">
          <Stack className="dashboard-step">
            <Text id="dispatch-number" as="span" className="dashboard-step-number">01</Text>
            <Text id="dispatch-title" as="h2">Guides</Text>
            <Text id="dispatch-copy" as="p">Check deliveries and their status.</Text>
            <Action id="open-guides" event="nav.guides" status="result" className="dashboard-link">Browse guides</Action>
          </Stack>
          <Stack className="dashboard-step">
            <Text id="settlement-number" as="span" className="dashboard-step-number">02</Text>
            <Text id="settlement-title" as="h2">Liquidations</Text>
            <Text id="settlement-copy" as="p">Review sales and returns.</Text>
            <Action id="open-liquidations" event="nav.liquidations" status="result" className="dashboard-link">Browse liquidations</Action>
          </Stack>
          <Stack className="dashboard-step">
            <Text id="collection-number" as="span" className="dashboard-step-number">03</Text>
            <Text id="collection-title" as="h2">Collections</Text>
            <Text id="collection-copy" as="p">Record payments against balances.</Text>
            <Action id="open-collections" event="nav.collections" status="result" className="dashboard-link">Manage collections</Action>
          </Stack>
        </Row>
      </Stack>
      <Stack as="section" className="dashboard-section dashboard-records">
        <Text id="records-title" as="h2">Keep records current</Text>
        <Row className="dashboard-record-grid">
          <Stack className="dashboard-record"><Text id="agency-title" as="h2">Agencies</Text><Text id="agency-copy" as="p">Contacts and assignments</Text><Action id="open-agencies" event="nav.agencies" status="result" className="dashboard-link">Manage agencies</Action></Stack>
          <Stack className="dashboard-record"><Text id="product-title" as="h2">Products</Text><Text id="product-copy" as="p">Catalog and pricing</Text><Action id="open-products" event="nav.products" status="result" className="dashboard-link">Manage products</Action></Stack>
          <Stack className="dashboard-record"><Text id="inventory-title" as="h2">Inventory</Text><Text id="inventory-copy" as="p">Available stock</Text><Action id="open-inventory" event="nav.inventory" status="result" className="dashboard-link">Check inventory</Action></Stack>
          <Collection id="admin-links" bind="dashboard.adminLinks" itemKey="id" label="Administration" maxItems={2}>
            {(item) => <Action event="nav.users" status="result" className="dashboard-link">{item.label}</Action>}
          </Collection>
        </Row>
      </Stack>
      <Status id="result" className="status" />
    </Stack>
  </View>;
}
