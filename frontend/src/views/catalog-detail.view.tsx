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
          <Stack className="workspace-account"><Text id="account-name" bind="identity.name" as="strong" /><Text id="account-role" bind="identity.role" as="span" /></Stack>
          <Action id="nav-logout" event="session.logout" status="result" className="nav-action nav-logout">Sign out</Action>
        </Row>
      </Stack>
    </Stack>
    <Row className="workspace-topbar"><Text id="topbar-context" as="span">SIDEC / Workspace</Text><Text id="topbar-title" as="strong">Record detail</Text></Row>
    <Stack as="main" className="workspace-main detail-main">
      <Action id="back" event="record.back" status="result" className="button button-secondary record-back">Back to list</Action>
      <Text bind="record.title" as="h1" className="workspace-title" />
      <Row className="detail-kicker"><Text bind="record.kind" /><Text bind="record.code" /></Row>
      <Stack as="section" className="detail-panel">
        <Stack className="detail-facts">
          <Stack className="detail-fact"><Text id="date-label" bind="record.dateLabel" as="span" /><Text bind="record.date" as="strong" /></Stack>
          <Stack className="detail-fact"><Text id="status-label" as="span">Status</Text><Text bind="record.status" as="strong" /></Stack>
          <Stack className="detail-fact detail-fact-wide"><Text id="notes-label" bind="record.notesLabel" as="span" /><Text bind="record.notes" as="strong" /></Stack>
          <Stack className="detail-fact detail-fact-wide"><Text id="financial-label" as="span">Financial summary</Text><Text bind="record.financial" as="strong" /></Stack>
        </Stack>
        <Collection id="related" bind="record.related" itemKey="id" label="Related records" maxItems={2}>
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
        <Collection id="editable-movements" bind="record.editableMovements" itemKey="id" label="Editable inventory movements" maxItems={30} as="ul" className="record-entries">
          {(item) => <Stack as="li" className="record-entry"><Text as="span">{item.label}</Text><Action event="inventory.movement-edit" param={item.id} status="result" className="agency-open">Edit</Action></Stack>}
        </Collection>
        <Row className="agency-pager"><Action id="previous" event="record.previous" status="result" className="button button-secondary">Previous page</Action><Action id="next" event="record.next" status="result" className="button button-secondary">Next page</Action></Row>
      </Stack>
      <Status id="result" className="status" />
    </Stack>
  </View>;
}
