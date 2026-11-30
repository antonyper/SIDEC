import { Action, Row, Stack, Status, Text, View } from '@aegis/ui';

export default function WarehouseIntro() {
  return <View title="Warehouse entrance" dataClass="internal" as="div" className="warehouse-page">
    <Stack as="main" className="warehouse-layout">
      <Stack className="warehouse-copy">
        <Row className="warehouse-brand"><Text id="brand-mark" as="span">SD</Text><Text id="brand-name" as="strong">SIDEC</Text></Row>
        <Stack className="warehouse-message">
          <Text id="intro-label" as="p" className="warehouse-kicker">Your workspace is ready</Text>
          <Text id="title" as="h1">The day starts at the warehouse.</Text>
          <Text id="description" as="p">Open the doors to manage deliveries, stock, settlements, and collections.</Text>
          <Row className="warehouse-actions">
            <Action id="open" event="intro.open" status="result" busyLabel="Opening…" className="warehouse-primary">Open warehouse</Action>
            <Action id="skip" event="nav.dashboard" status="result" className="warehouse-secondary">Skip introduction</Action>
          </Row>
          <Status id="result" className="warehouse-status" />
        </Stack>
        <Text id="footer" as="p" className="warehouse-footer">SIDEC · Distribution and consignment</Text>
      </Stack>
      <Stack className="warehouse-scene" as="section">
        <Stack className="warehouse-building">
          <Stack className="warehouse-sign"><Text id="sign" as="strong">SIDEC</Text><Text id="sign-detail" as="span">Dispatch warehouse</Text></Stack>
          <Stack className="warehouse-rack warehouse-rack-left" />
          <Stack className="warehouse-rack warehouse-rack-right" />
          <Stack className="warehouse-aisle" />
          <Stack className="warehouse-door warehouse-door-left" />
          <Stack className="warehouse-door warehouse-door-right" />
          <Stack className="warehouse-threshold" />
        </Stack>
        <Text id="scene-caption" as="p" className="warehouse-caption">Receiving → Dispatch → Settlement</Text>
      </Stack>
    </Stack>
  </View>;
}
