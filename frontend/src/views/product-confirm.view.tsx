import { Action, Row, Stack, Status, Text, View } from '@aegis/ui';

export default function ProductConfirm() {
  return <View title="Confirm product change" dataClass="internal" as="div" className="workspace">
    <Stack as="header" className="workspace-header">
      <Row className="workspace-brand"><Text id="brand-mark" as="span" className="workspace-mark">SD</Text><Text id="brand-name" as="span">SIDEC</Text></Row>
      <Stack className="workspace-menu">
        <Row className="workspace-links">
          <Action id="nav-home" event="nav.dashboard" status="result" className="nav-action">Overview</Action>
          <Action id="nav-agencies" event="nav.agencies" status="result" className="nav-action">Agencies</Action>
          <Action id="nav-collections" event="nav.collections" status="result" className="nav-action">Collections</Action>
          <Action id="nav-products" event="nav.products" status="result" className="nav-action nav-active">Products</Action>
          <Action id="nav-guides" event="nav.guides" status="result" className="nav-action">Guides</Action>
          <Action id="nav-liquidations" event="nav.liquidations" status="result" className="nav-action">Liquidations</Action>
          <Action id="nav-inventory" event="nav.inventory" status="result" className="nav-action">Inventory</Action>
          <Action id="nav-logout" event="session.logout" status="result" className="nav-action nav-logout">Sign out</Action>
        </Row>
      </Stack>
    </Stack>
    <Stack as="main" className="workspace-main detail-main">
      <Text bind="productConfirm.action" as="h1" className="workspace-title" />
      <Text id="confirm-intro" as="p" className="workspace-intro">Review this change before continuing.</Text>
      <Stack as="section" className="detail-panel">
        <Stack className="detail-facts">
          <Stack className="detail-fact"><Text id="record-label" as="span">Product</Text><Text bind="productConfirm.name" as="strong" /></Stack>
          <Stack className="detail-fact"><Text id="current-status-label" as="span">Current status</Text><Text bind="productConfirm.status" as="strong" /></Stack>
        </Stack>
        <Row className="detail-actions"><Action id="confirm" event="product.confirm" status="result" className="button button-danger">Confirm change</Action><Action id="cancel" event="product.cancel" status="result" className="button button-secondary">Cancel</Action></Row>
        <Status id="result" className="status" />
      </Stack>
    </Stack>
  </View>;
}
