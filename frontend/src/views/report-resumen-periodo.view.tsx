import { Action, Collection, Row, Stack, Status, Text, View } from '@luxel-framework/ui';

export default function ReportResumenPeriodo() {
  return <View title="Period summary" dataClass="internal" as="div" className="workspace">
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
    <Row className="workspace-topbar"><Text id="topbar-context" as="span">SIDEC / Workspace</Text><Text id="topbar-title" as="strong">Period summary</Text></Row>
    <Stack as="main" className="workspace-main detail-main">
      <Row className="detail-actions">
        <Action id="back" event="report.back" status="result" className="button button-secondary">Back to reports</Action>
      </Row>
      <Text id="title" as="h1" className="workspace-title">Period summary</Text>
      <Stack as="section" className="detail-panel">
        <Row className="detail-facts">
          <Stack className="detail-fact"><Text id="label-guides-issued" as="span">Guides issued</Text><Text id="guias-emitidas" bind="summary.guiasEmitidas" as="strong" /></Stack>
          <Stack className="detail-fact"><Text id="label-value-delivered" as="span">Value delivered</Text><Text id="valor-entregado" bind="summary.valorEntregado" as="strong" /></Stack>
          <Stack className="detail-fact"><Text id="label-total-liquidated" as="span">Total liquidated</Text><Text id="total-liquidado" bind="summary.totalLiquidado" as="strong" /></Stack>
          <Stack className="detail-fact"><Text id="label-total-collected" as="span">Total collected</Text><Text id="total-cobrado" bind="summary.totalCobrado" as="strong" /></Stack>
          <Stack className="detail-fact"><Text id="label-total-pending" as="span">Total pending</Text><Text id="total-pendiente" bind="summary.totalPendiente" as="strong" /></Stack>
        </Row>
      </Stack>
      <Status id="result" className="status" />
    </Stack>
  </View>;
}
