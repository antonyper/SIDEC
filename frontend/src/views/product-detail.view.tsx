import { Action, Row, Stack, Status, Text, View } from '@aegis/ui';

export default function ProductDetail() {
  return <View title="Product" dataClass="internal" as="div" className="workspace">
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
      <Text bind="product.name" as="h1" className="workspace-title" />
      <Row className="detail-kicker"><Text id="product-record-label">Product</Text><Text bind="product.code" /></Row>
      <Stack as="section" className="detail-panel">
        <Stack className="detail-facts">
          <Stack className="detail-fact"><Text id="category-label" as="span">Category</Text><Text bind="product.category" as="strong" /></Stack>
          <Stack className="detail-fact"><Text id="price-label" as="span">Price</Text><Text bind="product.price" as="strong" /></Stack>
          <Stack className="detail-fact"><Text id="status-label" as="span">Status</Text><Text bind="product.status" as="strong" /></Stack>
        </Stack>
        <Row className="detail-actions">
          <Action id="edit-product" event="product.edit" status="result" className="button">Edit product</Action>
          <Action id="change-product-status" event="product.change-status-request" status="result" className="button button-secondary">Change status</Action>
          <Action id="delete-product" event="product.delete-request" status="result" className="button button-danger">Delete product</Action>
        </Row>
        <Status id="result" className="status" />
      </Stack>
    </Stack>
  </View>;
}
