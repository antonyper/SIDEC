import { Action, Collection, Field, Row, Stack, Status, Text, View } from '@luxel-framework/ui';

export default function LiquidationForm() {
  return <View title="New liquidation" dataClass="internal" as="div" className="workspace">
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
    <Row className="workspace-topbar"><Text id="topbar-context" as="span">SIDEC / Workspace</Text><Text id="topbar-title" as="strong">New liquidation</Text></Row>
    <Stack as="main" className="workspace-main guide-main">
      <Text id="title" as="h1" className="workspace-title">New liquidation</Text>
      <Stack className="workspace-panel guide-form liquidation-picker">
        <Text id="select-heading" as="h2" className="agency-form-heading">Guide to liquidate</Text>
        <Stack className="guide-product-filter">
          <Stack className="agency-field"><Field name="query" label="Search guides" maxLength={80} /></Stack>
          <Action id="find-guide" event="liquidation.search" fields={['query']} status="result" className="button button-secondary">Search</Action>
        </Stack>
        <Collection id="choices" bind="liquidation.choices" itemKey="id" maxItems={20} label="Guides" as="ul" className="record-entries">
          {(item) => <Row as="li" className="record-entry"><Text as="strong">{item.label}</Text><Text>{item.agency}</Text><Action event="liquidation.choose-guide" param={item.id} fields={['date', 'notes', 'paid']} status="result" className="agency-open">{item.action}</Action></Row>}
        </Collection>
        <Row className="agency-pager"><Action id="previous" event="liquidation.previous" fields={[]} status="result" className="button button-secondary">Previous page</Action><Text id="page" bind="liquidation.page" /><Action id="next" event="liquidation.next" fields={[]} status="result" className="button button-secondary">Next page</Action></Row>
      </Stack>
      <Stack className="workspace-panel luxel-draft guide-form">
        <Row className="detail-kicker"><Text id="guide" bind="liquidation.guide" as="strong" /><Text id="agency-name" bind="liquidation.agency" /></Row>
        <Stack className="guide-details-grid">
          <Stack className="agency-field"><Field name="date" label="Date" type="date" required /></Stack>
          <Stack className="agency-field"><Field name="notes" label="Observation" maxLength={500} /></Stack>
        </Stack>
        <Collection id="lines" bind="liquidation.lines" itemKey="id" label="Products to liquidate" maxItems={30} className="guide-lines"
          changeEvent="liquidation.line" changeStatus="result">
          {(item) => <Stack className="guide-line-card flow-line-card">
            <Stack className="guide-line-product"><Text>Product</Text><Text as="strong">{item.name}</Text></Stack>
            <Stack className="guide-line-result"><Text>Delivered</Text><Text>{item.qty}</Text></Stack>
            <Stack className="guide-line-field"><Field name="returned" label="Returns" type="integer" min={0} maxLength={8} /></Stack>
            <Stack className="guide-line-result"><Text>Sold</Text><Text>{item.sold}</Text></Stack>
            <Stack className="guide-line-result"><Text>% Sold</Text><Text>{item.soldRate}</Text></Stack>
            <Stack className="guide-line-result"><Text>Price</Text><Text>{item.price}</Text></Stack>
            <Stack className="guide-line-field"><Field name="rate" label="Agency collection rate" type="decimal" maxLength={6} /></Stack>
            <Stack className="guide-line-field"><Field name="unit" label="Liquidation price" type="decimal" maxLength={11} required /></Stack>
            <Stack className="guide-line-result"><Text>Subtotal</Text><Text>{item.subtotal}</Text></Stack>
            <Action event="liquidation.remove-line" param={item.id} fields={['lines']} status="result" className="guide-remove">Remove</Action>
          </Stack>}
        </Collection>
        <Text id="line-notice" bind="liquidation.notice" as="p" className="guide-hint" />
        <Row className="agency-pager line-pager">
          <Collection id="line-previous" bind="liquidation.linePrevious" itemKey="id" maxItems={1}>
            {(item) => <Row><Action event="flow.line-previous" param={item.id} fields={['lines']} status="result" className="button button-secondary">Previous page</Action></Row>}
          </Collection>
          <Text id="line-page" bind="liquidation.linePage" />
          <Collection id="line-next" bind="liquidation.lineNext" itemKey="id" maxItems={1}>
            {(item) => <Row><Action event="flow.line-next" param={item.id} fields={['lines']} status="result" className="button button-secondary">Next page</Action></Row>}
          </Collection>
        </Row>
        <Row className="guide-total"><Text id="label-total-to-collect" as="strong">Total to collect</Text><Text id="total" bind="liquidation.total" /></Row>
        <Stack className="agency-field"><Field name="paid" type="decimal" label="Payment on account (optional)" placeholder="Leave blank if fully collected" maxLength={11} /></Stack>
        <Row className="detail-actions">
          <Action id="cancel" event="nav.liquidations" fields={[]} status="result" className="button button-secondary">Cancel</Action>
          <Collection id="commands" bind="liquidation.commands" itemKey="id" maxItems={1}>{(item) =>
            <Action event="liquidation.create" param={item.id} fields={['date', 'notes', 'paid', 'lines']} status="result" className="button">{item.label}</Action>
          }</Collection>
        </Row>
        <Status id="result" className="status" errorClassName="guide-error" />
      </Stack>
    </Stack>
  </View>;
}
