import { Action, Field, Row, Stack, Status, Text, View } from '@luxel-framework/ui';

export default function Login() {
  return <View title="Sign in" dataClass="internal" className="login-page">
    <Stack as="section" className="login-shell">
      <Stack className="login-story">
        <Row className="login-brand">
          <Text id="brand-mark" as="span" className="login-brand-mark">SD</Text>
          <Stack className="login-brand-copy">
            <Text id="brand-name" as="span">SIDEC</Text>
            <Text id="brand-description" as="span">Distribution and consignment</Text>
          </Stack>
        </Row>
        <Stack className="login-story-body">
          <Text id="story-title" as="h2">Every delivery accounted for.</Text>
          <Text id="story-copy" as="p">Keep publications moving from the warehouse to each agency, then close the loop on returns and collections.</Text>
          <Stack className="login-flow">
            <Text id="flow-dispatch" as="p" className="login-flow-step">Dispatch · Guides and stock</Text>
            <Text id="flow-settlement" as="p" className="login-flow-step">Settlement · Sales and returns</Text>
            <Text id="flow-collection" as="p" className="login-flow-step">Collection · Payments and balances</Text>
          </Stack>
        </Stack>
        <Text id="story-footer" as="p" className="login-story-footer">One clear record for every agency.</Text>
      </Stack>
      <Stack as="section" className="login-form-panel">
        <Stack className="login-form-inner">
          <Text id="title" as="h1" className="login-title">Welcome back</Text>
          <Text id="intro" as="p" className="login-intro">Sign in to your SIDEC workspace.</Text>
          <Stack as="form" className="login-form">
            <Field name="username" label="Username" maxLength={50} required autoComplete="username" />
            <Field name="password" label="Password" type="password" maxLength={128} required autoComplete="current-password" />
            <Action id="submit" event="session.login" status="result" busyLabel="Signing in…" className="login-submit">Sign in</Action>
          </Stack>
          <Status id="result" className="login-status" errorClassName="login-status-error" successClassName="login-status-success" />
          <Row className="language-switch login-language-switch"><Action id="language-es" event="nav.language-es" status="result" className="language-es">Español</Action><Action id="language-en" event="nav.language-en" status="result" className="language-en">English</Action></Row>
          <Text id="access-note" as="p" className="login-access-note">For authorized SIDEC staff only.</Text>
        </Stack>
      </Stack>
    </Stack>
  </View>;
}
