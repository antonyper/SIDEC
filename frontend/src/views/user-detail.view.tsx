import { Action, Collection, Row, Stack, Status, Text, View } from '@luxel-framework/ui';

export default function UserDetail() {
  return <View title="User access" dataClass="confidential" as="div" className="workspace">
    <Stack as="header" className="workspace-header"><Row className="workspace-brand"><Text id="brand-mark" as="span" className="workspace-mark">SD</Text><Stack className="workspace-brand-copy"><Text id="brand-name" as="strong">SIDEC</Text><Text id="brand-description" as="span">Distribution and consignment</Text></Stack></Row>
      <Stack className="workspace-menu"><Row className="workspace-links">
        <Action id="nav-home" event="nav.dashboard" status="result" className="nav-action">Overview</Action>
        <Row className="language-switch"><Action id="language-es" event="nav.language-es" status="result" className="language-es">Español</Action><Action id="language-en" event="nav.language-en" status="result" className="language-en">English</Action></Row>
        <Action id="nav-agencies" event="nav.agencies" status="result" className="nav-action">Agencies</Action>
        <Action id="nav-collections" event="nav.collections" status="result" className="nav-action">Collections</Action>
        <Action id="nav-products" event="nav.products" status="result" className="nav-action">Products</Action>
        <Action id="nav-guides" event="nav.guides" status="result" className="nav-action">Guides</Action>
        <Action id="nav-liquidations" event="nav.liquidations" status="result" className="nav-action">Liquidations</Action>
        <Action id="nav-inventory" event="nav.inventory" status="result" className="nav-action">Inventory</Action>
        <Action id="nav-users" event="nav.users" status="result" className="nav-action nav-active">Users</Action>
        <Collection id="report-links" bind="identity.reports" itemKey="id" maxItems={1} className="nav-report-links">
            {(item) => <Action event="nav.reports" param={item.id} status="result" className="nav-action">{item.label}</Action>}
          </Collection>
        <Stack className="workspace-account"><Text id="account-name" bind="identity.name" as="strong" /><Text id="account-role" bind="identity.role" as="span" /></Stack>
        <Action id="nav-logout" event="session.logout" status="result" className="nav-action nav-logout">Sign out</Action>
      </Row></Stack>
    </Stack>
    <Row className="workspace-topbar"><Text id="topbar-context" as="span">SIDEC / Administration</Text><Text id="topbar-title" as="strong">User access</Text></Row>
    <Stack as="main" className="workspace-main detail-main">
      <Action id="back" event="user.back" status="result" className="button button-secondary record-back">Back to users</Action>
      <Text bind="user.name" as="h1" className="workspace-title" />
      <Stack as="section" className="detail-panel"><Stack className="detail-facts">
        <Stack className="detail-fact"><Text id="username-label" as="span">Username</Text><Text bind="user.username" as="strong" /></Stack>
        <Stack className="detail-fact"><Text id="role-label" as="span">Role</Text><Text bind="user.role" as="strong" /></Stack>
        <Stack className="detail-fact"><Text id="status-label" as="span">Status</Text><Text bind="user.status" as="strong" /></Stack>
      </Stack><Row className="detail-actions"><Action id="edit" event="user.edit" status="result" className="button">Edit user</Action><Action id="toggle" event="user.toggle-status" status="result" className="button button-secondary">Change active status</Action></Row></Stack>
      <Text id="access-heading" as="h2" className="detail-related">Operator agency access</Text><Text id="access-note" as="p">Access changes apply immediately to the selected operator.</Text>
        <Row className="agency-register-meta"><Row><Text id="agency-label">Agencies</Text><Text bind="user.total" /></Row><Row><Text id="page-label">Page</Text><Text bind="user.page" /></Row></Row>
        <Stack as="table" className="agency-table"><Stack as="thead"><Stack as="tr"><Text as="th" id="code-heading">Code</Text><Text as="th" id="name-heading">Agency</Text><Text as="th" id="assignment-heading">Access</Text><Text as="th" id="action-heading">Change</Text></Stack></Stack>
          <Collection id="access-rows" bind="user.accessRows" itemKey="id" label="Agency assignments" maxItems={30} as="tbody">{(item) => <Stack as="tr"><Text as="td">{item.code}</Text><Text as="td">{item.name}</Text><Text as="td">{item.assigned}</Text><Stack as="td"><Action event="user.agency" param={item.id} status="result" className="agency-open">{item.action}</Action></Stack></Stack>}</Collection>
        </Stack>
        <Row className="agency-pager"><Action id="previous" event="user.previous" status="result" className="button button-secondary">Previous page</Action><Action id="next" event="user.next" status="result" className="button button-secondary">Next page</Action></Row>
      <Status id="result" className="status" />
    </Stack>
  </View>;
}
