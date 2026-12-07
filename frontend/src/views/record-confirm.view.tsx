import { Action, Collection, Row, Stack, Status, Text, View } from '@luxel-framework/ui';

export default function RecordConfirm() {
  return <View title="Confirm change" dataClass="internal" as="div" className="workspace">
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
    <Row className="workspace-topbar"><Text id="topbar-context" as="span">SIDEC / Workspace</Text><Text id="topbar-title" as="strong">Confirm change</Text></Row>
    <Stack as="main" className="workspace-main detail-main">
      <Text id="title" bind="confirmation.title" as="h1" className="workspace-title" />
      <Text id="description" bind="confirmation.description" as="p" className="workspace-intro" />
      <Stack as="section" className="detail-panel">
        <Stack className="detail-fact"><Text id="label-current-status" as="span">Current status</Text><Text bind="confirmation.status" as="strong" /></Stack>
        <Row className="detail-actions">
          <Collection id="guide-annul" bind="confirmation.guideAnnul" itemKey="id" maxItems={1}>{(item) => <Action event="guide.annul" param={item.id} fields={[]} status="result" className="button button-danger">{item.label}</Action>}</Collection>
          <Collection id="guide-reactivate" bind="confirmation.guideReactivate" itemKey="id" maxItems={1}>{(item) => <Action event="guide.reactivate" param={item.id} fields={[]} status="result" className="button">{item.label}</Action>}</Collection>
          <Collection id="liquidation-annul" bind="confirmation.liquidationAnnul" itemKey="id" maxItems={1}>{(item) => <Action event="liquidation.annul" param={item.id} fields={[]} status="result" className="button button-danger">{item.label}</Action>}</Collection>
          <Collection id="cancel" bind="confirmation.cancel" itemKey="id" maxItems={1}>{(item) => <Action event="flow.cancel" param={item.id} fields={[]} status="result" className="button button-secondary">{item.label}</Action>}</Collection>
        </Row>
        <Status id="result" className="status" />
      </Stack>
    </Stack>
  </View>;
}
