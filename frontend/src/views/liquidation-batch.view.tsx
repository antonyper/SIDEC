import { Action, Collection, Field, Row, Select, Stack, Status, Text, View } from '@luxel-framework/ui';

export default function LiquidationBatch() {
  return <View title="Liquidate by agency" dataClass="internal" as="div" className="workspace">
    <Stack as="header" className="workspace-header">
      <Row className="workspace-brand"><Text id="brand-mark" as="span" className="workspace-mark">SD</Text><Stack className="workspace-brand-copy"><Text id="brand-name" as="strong">SIDEC</Text><Text id="brand-description" as="span">Distribution and consignment</Text></Stack></Row>
      <Stack className="workspace-menu"><Row className="workspace-links">
        <Action id="nav-dashboard" event="nav.dashboard" status="result" className="nav-action">Overview</Action>
        <Row className="language-switch"><Action id="language-es" event="nav.language-es" status="result" className="language-es">Español</Action><Action id="language-en" event="nav.language-en" status="result" className="language-en">English</Action></Row>
        <Action id="nav-agencies" event="nav.agencies" status="result" className="nav-action">Agencies</Action>
        <Action id="nav-collections" event="nav.collections" status="result" className="nav-action">Collections</Action>
        <Action id="nav-products" event="nav.products" status="result" className="nav-action">Products</Action>
        <Action id="nav-guides" event="nav.guides" status="result" className="nav-action">Guides</Action>
        <Action id="nav-liquidations" event="nav.liquidations" status="result" className="nav-action nav-active">Liquidations</Action>
        <Action id="nav-inventory" event="nav.inventory" status="result" className="nav-action">Inventory</Action>
        <Collection id="report-links" bind="identity.reports" itemKey="id" maxItems={1} className="nav-report-links">
            {(item) => <Action event="nav.reports" param={item.id} status="result" className="nav-action">{item.label}</Action>}
          </Collection>
        <Stack className="workspace-account"><Text id="account-name" bind="identity.name" as="strong" /><Text id="account-role" bind="identity.role" as="span" /></Stack>
        <Action id="nav-logout" event="session.logout" status="result" className="nav-action nav-logout">Sign out</Action>
      </Row></Stack>
    </Stack>
    <Row className="workspace-topbar"><Text id="topbar-context" as="span">SIDEC / Workspace</Text><Text id="topbar-title" as="strong">Liquidate by agency</Text></Row>
    <Stack as="main" className="workspace-main guide-main">
      <Text id="title" as="h1" className="workspace-title">Liquidate by agency</Text>
      <Stack as="form" className="agency-filters">
        <Stack className="agency-field"><Select name="agency" label="Agency" options="batch.agencies" /></Stack>
        <Stack className="agency-field"><Field name="date" label="Liquidation date" type="date" required /></Stack>
        <Stack className="agency-field-wide"><Field name="notes" label="Observation (applies to every liquidation in this batch)" maxLength={500} /></Stack>
        <Action id="search" event="liquidation.batch-search" fields={['agency']} status="result" className="button agency-filter-action">Search</Action>
      </Stack>
      <Text id="notice" bind="batch.notice" as="p" className="guide-hint" />
      <Stack className="workspace-panel luxel-draft guide-form">
        <Collection id="lines" bind="batch.lines" itemKey="id" label="Pending guide lines" maxItems={30} className="guide-lines"
          changeEvent="liquidation.batch-line" changeStatus="result">
          {(item) => <Stack className="guide-line-card flow-line-card">
            <Stack className="guide-line-result"><Text>Guide</Text><Text as="strong">{item.guide}</Text></Stack>
            <Stack className="guide-line-product"><Text>Product</Text><Text as="strong">{item.name}</Text></Stack>
            <Stack className="guide-line-result"><Text>Delivered</Text><Text>{item.qty}</Text></Stack>
            <Stack className="guide-line-field"><Field name="returned" label="Returns" type="integer" min={0} maxLength={8} /></Stack>
            <Stack className="guide-line-result"><Text>Price</Text><Text>{item.unit}</Text></Stack>
            <Stack className="guide-line-result"><Text>Subtotal</Text><Text>{item.subtotal}</Text></Stack>
            <Action event="liquidation.batch-remove-guide" param={item.id} fields={['lines']} status="result" className="guide-remove">Remove guide</Action>
          </Stack>}
        </Collection>
        <Row className="agency-pager line-pager">
          <Collection id="line-previous" bind="batch.linePrevious" itemKey="id" maxItems={1}>
            {(item) => <Row><Action event="liquidation.batch-previous" param={item.id} fields={['lines']} status="result" className="button button-secondary">Previous page</Action></Row>}
          </Collection>
          <Text id="line-page" bind="batch.linePage" />
          <Collection id="line-next" bind="batch.lineNext" itemKey="id" maxItems={1}>
            {(item) => <Row><Action event="liquidation.batch-next" param={item.id} fields={['lines']} status="result" className="button button-secondary">Next page</Action></Row>}
          </Collection>
        </Row>
        <Row className="guide-total"><Text id="label-guides" as="strong">Guides included</Text><Text id="guides" bind="batch.guides" /></Row>
        <Row className="guide-total"><Text id="label-total-to-collect" as="strong">Total to collect</Text><Text id="total" bind="batch.total" /></Row>
        <Row className="detail-actions">
          <Action id="cancel" event="nav.liquidations" fields={[]} status="result" className="button button-secondary">Cancel</Action>
          <Collection id="commands" bind="batch.commands" itemKey="id" maxItems={1}>{(item) =>
            <Action event="liquidation.batch-create" param={item.id} fields={['date', 'notes', 'lines']} status="result" className="button">{item.label}</Action>
          }</Collection>
        </Row>
        <Status id="result" className="status" errorClassName="guide-error" />
      </Stack>
    </Stack>
  </View>;
}
