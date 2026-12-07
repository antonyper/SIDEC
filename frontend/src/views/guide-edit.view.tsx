import { Action, Collection, Field, Row, Select, Stack, Status, Text, View } from '@luxel-framework/ui';

export default function GuideEdit() {
  return <View title="Edit guide" dataClass="internal" as="div" className="workspace">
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
    <Row className="workspace-topbar"><Text id="topbar-context" as="span">SIDEC / Workspace</Text><Text id="topbar-title" as="strong">Edit guide</Text></Row>
    <Stack as="main" className="workspace-main guide-main">
      <Text id="title" bind="edit.title" as="h1" className="workspace-title" />
      <Stack className="workspace-panel luxel-draft guide-form">
        <Stack className="guide-details-grid">
          <Stack className="agency-field"><Field name="number" label="Guide no." maxLength={10} required /></Stack>
          <Stack className="agency-field"><Field name="date" label="Date" type="date" required /></Stack>
          <Stack className="agency-field"><Select name="agency" label="Agency" options="edit.agencies" required /></Stack>
          <Stack className="agency-field"><Select name="status" label="Status" options="edit.statuses" required /></Stack>
        </Stack>
        <Stack className="agency-field guide-notes"><Field name="notes" label="Observation" maxLength={500} /></Stack>
        <Text id="lines-heading" as="h2" className="agency-form-heading">Delivered products</Text>
        <Collection id="locked-lines" bind="edit.locked" itemKey="id" maxItems={30} label="Liquidated products">
          {(item) => <Stack className="guide-line-card">
            <Stack><Text as="strong">{item.name}</Text><Text>Liquidated line</Text></Stack>
            <Stack><Text>Quantity</Text><Text>{item.qty}</Text></Stack>
            <Stack><Text>Public price</Text><Text>{item.price}</Text></Stack>
            <Stack><Text>Agency collection rate</Text><Text>{item.rate}</Text></Stack>
            <Stack><Text>Subtotal</Text><Text>{item.total}</Text></Stack>
          </Stack>}
        </Collection>
        <Stack className="agency-field"><Field name="productquery" label="Find products by name or code" maxLength={80} /></Stack>
        <Collection id="lines" bind="edit.lines" itemKey="id" label="Product lines" maxItems={30}
          className="guide-lines" changeEvent="guide.edit-line" changeStatus="result">
          {(item) => <Stack className="guide-line-card flow-line-card">
            <Stack className="guide-line-product"><Select name="product" label="Product" options="edit.products" required className="luxel-required-choice" /></Stack>
            <Stack className="guide-line-field"><Field name="qty" label="Quantity" type="integer" min={1} max={99999999} maxLength={8} required /></Stack>
            <Stack className="guide-line-field"><Field name="price" label="Public price" type="decimal" maxLength={11} required /></Stack>
            <Stack className="guide-line-field"><Field name="rate" label="Agency collection rate" type="decimal" maxLength={6} required /></Stack>
            <Stack className="guide-line-result"><Text>Public subtotal</Text><Text>{item.subtotal}</Text></Stack>
            <Stack className="guide-line-result"><Text>Agency price</Text><Text>{item.unit}</Text></Stack>
            <Stack className="guide-line-result"><Text>Subtotal</Text><Text>{item.total}</Text></Stack>
            <Action event="guide.remove-edit-line" param={item.id} fields={['lines']} status="result" className="guide-remove">Remove</Action>
          </Stack>}
        </Collection>
        <Row className="agency-pager line-pager">
          <Collection id="line-previous" bind="edit.linePrevious" itemKey="id" maxItems={1}>
            {(item) => <Row><Action event="flow.line-previous" param={item.id} fields={['lines']} status="result" className="button button-secondary">Previous page</Action></Row>}
          </Collection>
          <Text id="line-page" bind="edit.linePage" />
          <Collection id="line-next" bind="edit.lineNext" itemKey="id" maxItems={1}>
            {(item) => <Row><Action event="flow.line-next" param={item.id} fields={['lines']} status="result" className="button button-secondary">Next page</Action></Row>}
          </Collection>
        </Row>
        <Row className="guide-total"><Text id="label-total-to-collect" as="strong">Total to collect</Text><Text id="total" bind="edit.total" /></Row>
        <Collection id="commands" bind="edit.commands" itemKey="id" maxItems={1}>
          {(item) => <Row className="detail-actions">
            <Action event="guide.find-edit-products" param={item.id} fields={['productquery', 'lines']} status="result" className="button button-secondary">Find products</Action>
            <Action event="guide.add-edit-line" param={item.id} fields={['lines']} status="result" className="button button-secondary">+ Add product</Action>
            <Action event="flow.cancel" param={item.id} fields={[]} status="result" className="button button-secondary">Cancel</Action>
            <Action event="guide.update" param={item.id} fields={['number', 'date', 'agency', 'status', 'notes', 'lines']} status="result" className="button">Save changes</Action>
          </Row>}
        </Collection>
        <Status id="result" className="status" errorClassName="guide-error" />
      </Stack>
    </Stack>
  </View>;
}
