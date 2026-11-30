import { Action, Collection, Stack, Status, Text, View } from '@aegis/ui';

export default function AgencyDetail() {
  return <View title="Agency" dataClass="internal" className="page">
    <Stack as="section" className="card">
      <Text bind="agency.name" as="h1" />
      <Text id="code-label">Code</Text><Text bind="agency.code" as="p" />
      <Text id="address-label">Address</Text><Text bind="agency.address" as="p" />
      <Text id="status-label">Status</Text><Text bind="agency.status" as="p" />
      <Text id="collections-title" as="h2">Collections</Text>
      <Collection bind="agency.collections" itemKey="id" label="Collections" maxItems={30} className="list">
        {(collection) => <Action event="collection.select" param={collection.id} status="result" className="list-item">{collection.label}</Action>}
      </Collection>
      <Status id="result" className="status" />
    </Stack>
  </View>;
}
