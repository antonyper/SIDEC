import { Action, Collection, Row, Stack, Status, Text, View } from '@luxel-framework/ui';

export default function ReportDetallePorAgencia() {
  return <View title="Detail by agency" dataClass="internal" as="div" className="workspace">
    <Stack as="header" className="workspace-header">
      <Row className="workspace-brand"><Text id="brand-mark" as="span" className="workspace-mark">SD</Text><Stack className="workspace-brand-copy"><Text id="brand-name" as="strong">SIDEC</Text><Text id="brand-description" as="span">Distribution and consignment</Text></Stack></Row>
      <Stack className="workspace-menu"><Row className="workspace-links">
        <Action id="nav-dashboard" event="nav.dashboard" status="result" className="nav-action">Overview</Action>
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
      </Row></Stack>
    </Stack>
    <Row className="workspace-topbar"><Text id="topbar-context" as="span">SIDEC / Workspace</Text><Text id="topbar-title" as="strong">Detail by agency</Text></Row>
    <Stack as="main" className="workspace-main agency-main">
      <Row className="detail-actions">
        <Action id="back" event="report.back" status="result" className="button button-secondary">Back to reports</Action>
      </Row>
      <Text id="title" as="h1" className="workspace-title">Detail by agency</Text>
      <Row className="detail-facts report-kpis">
        <Stack className="detail-fact"><Text id="label-in-sale" as="span">In sale</Text><Text id="en-venta" bind="report.enVenta" as="strong" /></Stack>
        <Stack className="detail-fact"><Text id="label-near-due" as="span">Near due (25-30 days)</Text><Text id="near-due" bind="report.nearDue" as="strong" /></Stack>
        <Stack className="detail-fact"><Text id="label-overdue" as="span">Overdue (30+ days)</Text><Text bind="report.overdue" as="strong" /></Stack>
        <Stack className="detail-fact"><Text id="label-partial" as="span">Partially liquidated</Text><Text bind="report.partial" as="strong" /></Stack>
        <Stack className="detail-fact"><Text id="label-total-guides" as="span">Total guides</Text><Text id="total-guides" bind="report.totalGuides" as="strong" /></Stack>
        <Stack className="detail-fact"><Text id="label-grand-total" as="span">50% estimate</Text><Text id="grand-total" bind="report.grandTotal" as="strong" /></Stack>
      </Row>
      <Row className="agency-register-meta"><Row><Text id="results-label">Lines</Text><Text bind="report.total" /></Row><Row><Text id="page-label">Page</Text><Text bind="report.page" /></Row></Row>
      <Stack as="table" className="agency-table catalog-table">
        <Stack as="thead"><Stack as="tr">
          <Text as="th" id="agency-heading">Agency</Text><Text as="th" id="guide-heading">Guide</Text>
          <Text as="th" id="product-heading">Product</Text><Text as="th" id="quantity-heading">Quantity</Text>
          <Text as="th" id="estimate-heading">50% estimate</Text>
        </Stack></Stack>
        <Collection bind="report.items" itemKey="id" label="Detail by agency" maxItems={30} as="tbody">
          {(item) => <Stack as="tr"><Text as="td" className="agency-name">{item.agency}</Text><Text as="td" className="agency-code">{item.guide}</Text>
            <Text as="td">{item.product}</Text><Text as="td">{item.quantity}</Text>
            <Text as="td" className="product-price">{item.estimate}</Text></Stack>}
        </Collection>
      </Stack>
      <Row className="agency-pager"><Action id="previous" event="report.previous" status="result" className="button button-secondary">Previous page</Action><Action id="next" event="report.next" status="result" className="button button-secondary">Next page</Action></Row>
      <Status id="result" className="status" />
    </Stack>
  </View>;
}
