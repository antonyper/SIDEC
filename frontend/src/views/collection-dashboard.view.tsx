import { Action, Bar, Collection, Row, Stack, Status, Text, View } from '@luxel-framework/ui';

export default function CollectionDashboard() {
  return <View title="Collection dashboard" dataClass="internal" as="div" className="workspace">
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
    <Row className="workspace-topbar"><Text id="topbar-context" as="span">SIDEC / Workspace</Text><Text id="topbar-title" as="strong">Collection dashboard</Text></Row>
    <Stack as="main" className="workspace-main guide-main">
      <Text id="title" as="h1" className="workspace-title">Collection dashboard</Text>
      <Row className="detail-facts report-kpis">
        <Stack className="detail-fact"><Text id="label-total-50-estimate" as="span">Total 50% estimate</Text><Text bind="report.estimate" as="strong" /></Stack>
        <Stack className="detail-fact"><Text id="label-debt-to-collect" as="span">Debt to collect</Text><Text bind="report.debt" as="strong" /></Stack>
        <Stack className="detail-fact"><Text id="label-overdue-guides-30-days" as="span">Overdue guides (30 days)</Text><Text bind="report.late" as="strong" /></Stack>
        <Stack className="detail-fact"><Text id="label-50-estimate-for-overdue-guides" as="span">50% estimate for overdue guides</Text><Text id="late-estimate" bind="report.lateEstimate" as="strong" /></Stack>
      </Row>
      <Row className="detail-actions">
        <Collection bind="report.links" itemKey="id" maxItems={30} label="Individual reports" className="report-link-list">
          {(item) => <Action event="report.open" param={item.id} status="result" className="button button-secondary">{item.label}</Action>}
        </Collection>
      </Row>
      <Row className="report-panels">
        <Stack as="section" className="workspace-panel guide-form">
          <Text as="h2" id="month-heading">50% estimate by month</Text>
          <Text id="months-empty" bind="report.monthsEmpty" />
          <Collection bind="report.months" itemKey="id" maxItems={20} label="50% estimate by month" className="report-months">
            {(item) => <Stack className="report-column"><Text>{item.display}</Text><Bar value={item.value} scale={item.scale} vertical className="report-column-bar" /><Text>{item.label}</Text></Stack>}
          </Collection>
        </Stack>
        <Stack as="section" className="workspace-panel guide-form">
          <Text as="h2" id="state-heading">Estimate by guide status</Text>
          <Text id="states-empty" bind="report.statesEmpty" />
          <Collection bind="report.states" itemKey="id" maxItems={3} label="Estimate by guide status" className="report-bars">
            {(item) => <Stack className="report-bar"><Row><Text>{item.label}</Text><Text as="strong">{item.display}</Text></Row><Bar value={item.value} scale={item.scale} /></Stack>}
          </Collection>
        </Stack>
        <Stack as="section" className="workspace-panel guide-form">
          <Text as="h2" id="agency-heading">Estimate by agency</Text>
          <Text id="agencies-empty" bind="report.agenciesEmpty" />
          <Stack className="flow-table-wrap">
            <Stack as="table" className="agency-table flow-table">
              <Stack as="thead"><Stack as="tr"><Text id="label-agency" as="th">Agency</Text><Text id="label-no-of-guides" as="th">No. of guides</Text><Text id="label-no-of-products" as="th">No. of products</Text><Text id="label-estimated-amount" as="th">Estimated amount</Text></Stack></Stack>
              <Collection id="agency-estimates" bind="report.agencies" itemKey="id" maxItems={20} as="tbody" label="Estimate by agency">
                {(item) => <Stack as="tr"><Text as="td">{item.name}</Text><Text as="td">{item.guides}</Text><Text as="td">{item.products}</Text><Text as="td">{item.amount}</Text></Stack>}
              </Collection>
            </Stack>
          </Stack>
        </Stack>
        <Stack as="section" className="workspace-panel guide-form">
          <Text as="h2" id="debtor-heading">Top 10 agencies by debt</Text>
          <Text id="debtors-empty" bind="report.debtorsEmpty" />
          <Collection bind="report.debtors" itemKey="id" maxItems={10} label="Top 10 agencies by debt" className="report-bars">
            {(item) => <Stack className="report-bar"><Row><Text>{item.label}</Text><Text as="strong">{item.display}</Text></Row><Bar value={item.value} scale={item.scale} /></Stack>}
          </Collection>
        </Stack>
      </Row>
      <Row className="agency-pager"><Action id="previous" event="report.previous" status="result" className="button button-secondary">Previous page</Action><Text bind="report.page" /><Action id="next" event="report.next" status="result" className="button button-secondary">Next page</Action></Row>
      <Status id="result" className="status" />
    </Stack>
  </View>;
}
