import { Action, Collection, Field, Row, Stack, Status, Text, View } from '@luxel-framework/ui';

export default function Users() {
  return <View title="Users" dataClass="confidential" as="div" className="workspace">
    <Stack as="header" className="workspace-header">
      <Row className="workspace-brand"><Text id="brand-mark" as="span" className="workspace-mark">SD</Text><Stack className="workspace-brand-copy"><Text id="brand-name" as="strong">SIDEC</Text><Text id="brand-description" as="span">Distribution and consignment</Text></Stack></Row>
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
    <Row className="workspace-topbar"><Text id="topbar-context" as="span">SIDEC / Administration</Text><Text id="topbar-title" as="strong">Users</Text></Row>
    <Stack as="main" className="workspace-main agency-main">
      <Row className="agency-page-heading"><Stack className="agency-heading-copy"><Text id="title" as="h1" className="workspace-title">Users</Text><Text id="intro" as="p" className="workspace-intro">Manage access and operator assignments.</Text></Stack><Row><Action id="export-database" event="admin.export" status="result" className="button button-secondary">Export database</Action><Action id="new-user" event="user.new" status="result" className="button agency-create">New user</Action></Row></Row>
      <Stack as="form" className="agency-filters catalog-filters"><Field name="query" label="Search users" maxLength={80} /><Action id="search" event="users.search" status="result" className="button">Search</Action></Stack>
      <Row className="agency-register-meta"><Row><Text id="results-label">Users</Text><Text bind="users.total" /></Row><Row><Text id="page-label">Page</Text><Text bind="users.page" /></Row></Row>
      <Stack as="table" className="agency-table user-table"><Stack as="thead"><Stack as="tr"><Text as="th" id="name-heading">Name</Text><Text as="th" id="username-heading">Username</Text><Text as="th" id="role-heading">Role</Text><Text as="th" id="status-heading">Status</Text><Text as="th" id="actions-heading">Details</Text></Stack></Stack>
        <Collection bind="users.items" itemKey="id" label="Users" maxItems={30} as="tbody">{(item) => <Stack as="tr"><Text as="td" className="agency-name">{item.name}</Text><Text as="td">{item.username}</Text><Text as="td">{item.role}</Text><Stack as="td"><Text as="span" state={item.statusState} stateClasses={{ active: 'badge badge-ok', inactive: 'badge badge-off' }}>{item.statusLabel}</Text></Stack><Stack as="td"><Action event="user.select" param={item.id} status="result" className="agency-open">Open</Action></Stack></Stack>}</Collection>
      </Stack>
      <Row className="agency-pager"><Action id="previous" event="users.previous" status="result" className="button button-secondary">Previous page</Action><Action id="next" event="users.next" status="result" className="button button-secondary">Next page</Action></Row>
      <Status id="result" className="status" />
    </Stack>
  </View>;
}
