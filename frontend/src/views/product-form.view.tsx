import { Action, Field, Row, Stack, Status, Text, View } from '@aegis/ui';

export default function ProductForm() {
  return <View title="Product form" dataClass="internal" as="div" className="workspace">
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
    <Stack as="main" className="workspace-main agency-main">
      <Text bind="productForm.title" as="h1" className="workspace-title" />
      <Text bind="productForm.summary" as="p" className="workspace-intro" />
      <Stack as="form" className="workspace-panel agency-form">
        <Text id="form-heading" as="h2" className="agency-form-heading">Product details</Text>
        <Stack className="agency-field agency-field-wide"><Field name="name" label="Product name" maxLength={100} required autoComplete="off" /></Stack>
        <Stack className="agency-field"><Field name="category" label="Category" maxLength={50} autoComplete="off" /></Stack>
        <Stack className="agency-field"><Field name="price" label="Price" type="decimal" required /></Stack>
        <Row className="controls agency-form-actions"><Action id="save" event="product.save" status="result" busyLabel="Saving…" className="button">Save product</Action><Action id="cancel" event="product.cancel" status="result" className="button button-secondary">Cancel</Action></Row>
        <Status id="result" className="status agency-form-status" />
      </Stack>
    </Stack>
  </View>;
}
