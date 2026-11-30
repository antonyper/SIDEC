import { Action, Collection, Field, Row, Stack, Status, Text, View } from '@aegis/ui';

export default function Agencies() {
  return <View title="Agencies" dataClass="internal" className="page">
    <Stack as="section" className="card">
      <Text id="title" as="h1">Agencies</Text>
      <Stack as="form" className="form">
        <Field name="query" label="Search by name or code" maxLength={80} />
        <Action id="search" event="agencies.search" status="result" className="button">Search</Action>
      </Stack>
      <Row className="meta"><Text id="results-label">Results:</Text><Text bind="agencies.total" /><Text id="page-label">Page:</Text><Text bind="agencies.page" /></Row>
      <Collection bind="agencies.items" itemKey="id" label="Agencies" maxItems={30} className="list">
        {(agency) => <Action event="agency.select" param={agency.id} status="result" className="list-item">{agency.label}</Action>}
      </Collection>
      <Row className="controls">
        <Action id="previous" event="agencies.previous" status="result" className="button">Previous page</Action>
        <Action id="next" event="agencies.next" status="result" className="button">Next page</Action>
      </Row>
      <Status id="result" className="status" />
    </Stack>
  </View>;
}
