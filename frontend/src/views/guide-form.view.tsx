import { Action, Collection, Field, Row, Select, Stack, Status, Text, View } from '@luxel-framework/ui';

export default function GuideForm() {
  return <View title="New guide" dataClass="internal" as="div" className="workspace">
    <Stack as="header" className="workspace-header">
      <Row className="workspace-brand"><Text id="brand-mark" as="span" className="workspace-mark">SD</Text><Stack className="workspace-brand-copy"><Text id="brand-name" as="strong">SIDEC</Text><Text id="brand-description" as="span">Distribution and consignment</Text></Stack></Row>
      <Stack className="workspace-menu"><Row className="workspace-links">
        <Action id="nav-dashboard" event="nav.dashboard" status="result" className="nav-action">Overview</Action>
        <Row className="language-switch"><Action id="language-es" event="nav.language-es" status="result" className="language-es">Español</Action><Action id="language-en" event="nav.language-en" status="result" className="language-en">English</Action></Row>
        <Action id="nav-agencies" event="nav.agencies" status="result" className="nav-action">Agencies</Action>
        <Action id="nav-collections" event="nav.collections" status="result" className="nav-action">Collections</Action>
        <Action id="nav-products" event="nav.products" status="result" className="nav-action">Products</Action>
        <Action id="nav-guides" event="nav.guides" status="result" className="nav-action nav-active">Guides</Action>
        <Action id="nav-liquidations" event="nav.liquidations" status="result" className="nav-action">Liquidations</Action>
        <Action id="nav-inventory" event="nav.inventory" status="result" className="nav-action">Inventory</Action>
        <Collection id="report-links" bind="identity.reports" itemKey="id" maxItems={1} className="nav-report-links">
            {(item) => <Action event="nav.reports" param={item.id} status="result" className="nav-action">{item.label}</Action>}
          </Collection>
        <Stack className="workspace-account"><Text id="account-name" bind="identity.name" as="strong" /><Text id="account-role" bind="identity.role" as="span" /></Stack>
        <Action id="nav-logout" event="session.logout" status="result" className="nav-action nav-logout">Sign out</Action>
      </Row></Stack>
    </Stack>
    <Row className="workspace-topbar"><Text id="topbar-context" as="span">SIDEC / Guides</Text><Text id="topbar-title" as="strong">New guide</Text></Row>
    <Stack as="main" className="workspace-main guide-main">
      <Row className="guide-page-heading"><Stack><Text id="title" as="h1" className="workspace-title">Create a guide</Text><Text id="intro" as="p" className="workspace-intro">Record a delivery with product lines and agency collection values.</Text></Stack><Action id="back" event="guide.cancel" fields={[]} status="result" className="button button-secondary">Back to guides</Action></Row>
      <Stack as="div" className="workspace-panel luxel-draft guide-form">
        <Text id="details-heading" as="h2" className="agency-form-heading">Delivery details</Text>
        <Stack className="guide-details-grid">
          <Stack className="agency-field"><Field name="number" label="Guide number" maxLength={10} required /></Stack>
          <Stack className="agency-field"><Field name="date" label="Delivery date" type="date" required /></Stack>
          <Stack className="agency-field"><Select name="agency" label="Agency" options="guideForm.agencies" required className="luxel-required-choice" /><Action id="update-agency-rates" event="guide.agency" fields={['number', 'date', 'agency', 'defaultrate', 'notes', 'productquery', 'lines']} status="result" className="button button-secondary">Update agency rates</Action></Stack>
          <Stack className="agency-field"><Select name="defaultrate" label="Suggested collection rate" options="guideForm.rates" /></Stack>
        </Stack>
        <Text id="rate-hint" as="p" className="guide-hint">Choose an agency, then update its rates. Each product line can use its own rate.</Text>
        <Row className="guide-section-heading"><Text id="lines-heading" as="h2" className="agency-form-heading">Delivered products</Text><Text id="lines-limit" as="span" className="guide-hint">Up to 30 lines</Text></Row>
        <Stack className="guide-product-filter"><Stack className="agency-field"><Field name="productquery" label="Find products by name or code" maxLength={80} /></Stack><Row className="guide-filter-actions"><Action id="find-products" event="guide.find-products" fields={['number', 'date', 'agency', 'defaultrate', 'notes', 'productquery', 'lines']} status="result" className="button button-secondary">Find products</Action><Action id="clear-products" event="guide.clear-products" fields={['number', 'date', 'agency', 'defaultrate', 'notes', 'productquery', 'lines']} status="result" className="button button-secondary">Show all products</Action></Row></Stack>
        <Collection bind="guideForm.lines" itemKey="id" id="lines" label="Product lines" maxItems={30} className="guide-lines" changeEvent="guide.line-change" changeStatus="result">{(item) =>
          <Stack className="guide-line-card">
            <Stack className="guide-line-product"><Text id="product-label">Product</Text><Select name="product" label="Product" options="guideForm.products" required className="luxel-required-choice" /></Stack>
            <Stack className="guide-line-field"><Text id="quantity-label">Quantity</Text><Field name="qty" label="Quantity" type="integer" min={1} max={999999} maxLength={6} required className="luxel-calc-qty" /></Stack>
            <Stack className="guide-line-field"><Text id="price-label">Public price (PEN)</Text><Field name="price" label="Public price in PEN" type="decimal" maxLength={11} required className="luxel-calc-price" /></Stack>
            <Stack className="guide-line-field"><Text id="rate-label">Agency rate (%)</Text><Field name="rate" label="Agency collection percentage" type="decimal" maxLength={6} required className="luxel-calc-rate" /></Stack>
            <Stack className="guide-line-result"><Text id="subtotal-label">Public subtotal (PEN)</Text><Text className="luxel-calc-subtotal">{item.subtotal}</Text></Stack>
            <Stack className="guide-line-result"><Text id="agency-total-label">Agency total (PEN)</Text><Text className="luxel-calc-agency">{item.agencytotal}</Text></Stack>
            <Action event="guide.remove-line" param={item.id} fields={['lines']} status="result" className="guide-remove">Remove line</Action>
          </Stack>
        }</Collection>
        <Text id="catalog-note" bind="guideForm.catalogNote" as="p" className="guide-hint" />
        <Action id="add-line" event="guide.add-line" fields={['number', 'date', 'agency', 'defaultrate', 'notes', 'productquery', 'lines']} status="result" className="button button-secondary guide-add">+ Add product</Action>
        <Stack className="agency-field guide-notes"><Field name="notes" label="Notes (optional)" maxLength={500} /></Stack>
        <Row className="guide-total"><Text id="total-label" as="strong">Agency collection total (PEN)</Text><Text id="total" bind="guideForm.total" className="luxel-calc-total">0.00</Text></Row>
        <Row className="controls agency-form-actions"><Action id="save" event="guide.save" fields={['number', 'date', 'agency', 'notes', 'lines']} status="result" busyLabel="Creating…" className="button">Create guide</Action></Row>
        <Status id="result" className="status" errorClassName="guide-error" />
      </Stack>
    </Stack>
  </View>;
}
