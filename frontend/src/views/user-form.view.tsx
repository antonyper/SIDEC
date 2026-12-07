import { Action, Collection, Field, Row, Select, Stack, Status, Text, View } from '@luxel-framework/ui';

export default function UserForm() {
  return <View title="User details" dataClass="confidential" as="div" className="workspace">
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
    <Row className="workspace-topbar"><Text id="topbar-context" as="span">SIDEC / Administration</Text><Text id="topbar-title" as="strong">User details</Text></Row>
    <Stack as="main" className="workspace-main agency-main"><Text bind="userForm.title" as="h1" className="workspace-title" />
      <Text id="form-note" as="p" className="workspace-intro">The username cannot be changed after creation. Leave the password blank to keep the current one.</Text>
      <Stack as="div" className="workspace-panel agency-form">
        <Text id="form-heading" as="h2" className="agency-form-heading">Account</Text>
        <Stack className="agency-field"><Field name="name" label="Name" maxLength={150} required /></Stack>
        <Stack className="agency-field"><Field name="username" label="Username" maxLength={50} required autoComplete="username" /></Stack>
        <Stack className="agency-field"><Field name="password" label="Password" type="password" maxLength={256} /></Stack>
        <Stack className="agency-field"><Select name="role" label="Role" options="userForm.roles" required /></Stack>
        <Row className="controls agency-form-actions"><Action id="save" event="user.save" fields={['name', 'username', 'password', 'role']} status="result" busyLabel="Saving…" className="button">Save user</Action><Action id="cancel" event="user.cancel" fields={[]} status="result" className="button button-secondary">Cancel</Action></Row>
        <Status id="result" className="status" />
      </Stack>
    </Stack>
  </View>;
}
