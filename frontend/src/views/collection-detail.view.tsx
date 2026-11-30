import { Action, Stack, Status, Text, View } from '@aegis/ui';

export default function CollectionDetail() {
  return <View title="Collection" dataClass="confidential" className="page">
    <Stack as="section" className="card">
      <Text id="title" as="h1">Collection</Text>
      <Text id="agency-label">Agency</Text><Text bind="collection.agency" as="p" />
      <Text bind="collection.amount" as="p" label="Total" />
      <Text bind="collection.paid" as="p" label="Paid" />
      <Text bind="collection.pending" as="p" label="Outstanding" />
      <Text id="status-label">Status</Text><Text bind="collection.status" as="p" />
      <Action id="mark" event="collection.mark-collected" status="result" busyLabel="Recording…" className="button">Mark as collected</Action>
      <Status id="result" className="status" />
    </Stack>
  </View>;
}
