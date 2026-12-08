import { Action, Collection, Row, Stack, Status, Text, View } from '@luxel-framework/ui';

export default function CatalogDetail() {
  return <View title="Record detail" dataClass="internal" as="div" className="workspace">
    <Stack as="header" className="workspace-header">
      <Row className="workspace-brand"><Text id="brand-mark" as="span" className="workspace-mark">SD</Text><Stack className="workspace-brand-copy"><Text id="brand-name" as="strong">SIDEC</Text><Text id="brand-description" as="span">Distribution and consignment</Text></Stack></Row>
      <Stack className="workspace-menu">
        <Row className="workspace-links">
          <Action id="nav-home" event="nav.dashboard" status="result" className="nav-action">Overview</Action>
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
    <Row className="workspace-topbar"><Text id="topbar-context" as="span">SIDEC / Workspace</Text><Text id="topbar-title" as="strong">Record detail</Text></Row>
    <Stack as="main" className="workspace-main detail-main">
      <Row className="detail-actions">
        <Action id="back" event="record.back" status="result" className="button button-secondary record-back">Back to list</Action>
        <Collection id="flow-edit" bind="record.edit" itemKey="id" maxItems={1}>{(item) => <Action event="guide.edit" param={item.id} status="result" className="button button-secondary">{item.label}</Action>}</Collection>
        <Collection id="flow-liquidate" bind="record.liquidate" itemKey="id" maxItems={1}>{(item) => <Action event="liquidation.start" param={item.id} status="result" className="button">{item.label}</Action>}</Collection>
        <Collection id="flow-annul" bind="record.annul" itemKey="id" maxItems={1}>{(item) => <Action event="guide.annul-request" param={item.id} status="result" className="button button-danger">{item.label}</Action>}</Collection>
        <Collection id="flow-reactivate" bind="record.reactivate" itemKey="id" maxItems={1}>{(item) => <Action event="guide.reactivate-request" param={item.id} status="result" className="button button-secondary">{item.label}</Action>}</Collection>
        <Collection id="flow-annulliquidation" bind="record.annulliquidation" itemKey="id" maxItems={1}>{(item) => <Action event="liquidation.annul-request" param={item.id} status="result" className="button button-danger">{item.label}</Action>}</Collection>
        <Collection id="flow-pdf" bind="record.pdf" itemKey="id" maxItems={1}>{(item) => <Action event="record.download" param={item.id} status="result" className="button button-secondary">{item.label}</Action>}</Collection>
      </Row>
      <Text bind="record.title" as="h1" className="workspace-title" />
      <Row className="detail-kicker"><Text bind="record.kind" /><Text bind="record.code" /></Row>
      <Stack as="section" className="detail-panel">
        <Stack className="detail-facts">
          <Stack className="detail-fact"><Text id="date-label" bind="record.dateLabel" as="span" /><Text bind="record.date" as="strong" /></Stack>
          <Stack className="detail-fact"><Text id="status-label" as="span">Status</Text><Text bind="record.status" as="strong" /></Stack>
          <Stack className="detail-fact detail-fact-wide"><Text id="notes-label" bind="record.notesLabel" as="span" /><Text bind="record.notes" as="strong" /></Stack>
          <Text id="agency" bind="record.agency" as="strong" />
        </Stack>
        <Collection id="collection-summary" bind="record.summary" itemKey="id" maxItems={1}>{(item) =>
          <Stack className="detail-panel">
            <Row className="detail-kicker"><Text as="h2">Collection</Text><Text as="strong">{item.status}</Text></Row>
            <Row className="detail-facts">
              <Stack className="detail-fact"><Text id="label-total-amount" as="span">Total amount</Text><Text as="strong">{item.amount}</Text></Stack>
              <Stack className="detail-fact"><Text as="span">{item.paidLabel}</Text><Text as="strong">{item.paid}</Text></Stack>
              <Stack className="detail-fact"><Text as="span">{item.pendingLabel}</Text><Text as="strong">{item.pending}</Text></Stack>
            </Row>
          </Stack>
        }</Collection>
        <Collection id="related" bind="record.related" itemKey="id" label="Related records" maxItems={30}>
          {(item) => <Action event="record.open-related" param={item.id} status="result" className="button button-secondary">{item.label}</Action>}
        </Collection>
      </Stack>
      <Stack as="section" className="detail-related">
        <Text id="entries-heading" as="h2">Record lines</Text>
        <Collection id="movement-actions" bind="record.adminActions" itemKey="id" label="Inventory actions" maxItems={1}>
          {(item) => <Action event="inventory.movement-new" param={item.id} status="result" className="button">{item.label}</Action>}
        </Collection>
        <Row className="agency-register-meta"><Row><Text id="entries-label">Record lines</Text><Text bind="record.total" /></Row><Row><Text id="page-label">Page</Text><Text bind="record.page" /></Row></Row>
        <Collection bind="record.items" itemKey="id" label="Record entries" maxItems={30} as="ul" className="record-entries">
          {(item) => <Stack as="li" className="record-entry"><Text as="strong">{item.label}</Text><Text as="span">{item.detail}</Text></Stack>}
        </Collection>
        <Stack className="flow-table-wrap liquidation-detail-table">
          <Stack as="table" className="agency-table flow-table">
            <Stack as="thead"><Stack as="tr">
              <Text id="label-product" as="th">Product</Text><Text id="label-public-price" as="th">Public price</Text><Text id="label-agency-price" as="th">Agency price</Text>
              <Text id="label-delivered-quantity" as="th">Delivered quantity</Text><Text id="label-sold" as="th">Sold</Text><Text id="label-returns" as="th">Returns</Text>
              <Text id="label-sold-percent" as="th">% Sold</Text><Text id="label-total" as="th">Total</Text>
            </Stack></Stack>
            <Collection id="liquidation-lines" bind="record.liquidationLines" itemKey="id" label="Details" maxItems={30} as="tbody">{(item) =>
              <Stack as="tr">
                <Text as="td">{item.label}</Text><Text as="td">{item.price}</Text><Text as="td">{item.agencyPrice}</Text>
                <Text as="td">{item.delivered}</Text><Text as="td">{item.sold}</Text><Text as="td">{item.returned}</Text>
                <Text as="td">{item.soldRate}</Text><Text as="td">{item.total}</Text>
              </Stack>
            }</Collection>
          </Stack>
        </Stack>
        <Collection id="editable-movements" bind="record.editableMovements" itemKey="id" label="Editable inventory movements" maxItems={30} as="ul" className="record-entries">
          {(item) => <Stack as="li" className="record-entry"><Text as="span">{item.label}</Text><Action event="inventory.movement-edit" param={item.id} status="result" className="agency-open">Edit</Action></Stack>}
        </Collection>
        <Row className="agency-pager"><Action id="previous" event="record.previous" status="result" className="button button-secondary">Previous page</Action><Action id="next" event="record.next" status="result" className="button button-secondary">Next page</Action></Row>
      </Stack>
      <Status id="result" className="status" />
    </Stack>
  </View>;
}
