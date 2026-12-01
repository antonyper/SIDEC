# @luxel/ui — writing Luxel views

You write views in TSX with these components. `luxel build` turns each view into:

- a compiled HTML template;
- a slot map;
- a VSA manifest.

Per request, the server fills the template's slots with escaped text. In the browser, the
universal runtime **resumes** the page that is already painted. Your JSX runs once, at build time,
in Node. None of your code ever reaches the browser.

## A view

```tsx
// src/views/secure-transfer.view.tsx  →  view id "secure-transfer"
import { Action, Field, Row, Stack, Status, Text, View } from '@luxel/ui';

export default function SecureTransfer() {
  return (
    <View title="Transferencia Segura" dataClass="confidential" className="scenario-a">
      <Stack as="section" className="card transfer">
        <Text id="title" as="h1">Transferencia Segura</Text>
        <Row as="p" className="balance">
          <Text bind="account.balance" label="Saldo disponible" className="balance__value" />
        </Row>
        <Stack as="form" className="form">
          <Field name="recipient" label="Destinatario" maxLength={80} required />
          <Field name="amount" label="Monto" type="decimal" maxLength={16} required placeholder="0.00" />
          <Action id="authorize" event="transfer.submit" status="result" busyLabel="Autorizando…"
                  onSuccess={{ clear: ['recipient', 'amount'] }} className="button">
            Autorizar Pago
          </Action>
        </Stack>
        <Status id="result" errorClassName="notice notice--error" successClassName="notice notice--success" />
      </Stack>
    </View>
  );
}
```

A project looks like an Astro project:

```text
luxel.config.ts                 routes, variants, stylesheets, runtime messages
src/views/<id>.view.tsx         one view per file (the file name is the view id)
src/components/                 your helper components
src/canvas/<id>.canvas.json     Luxel Visual layouts, hand-written (see "Canvas" below)
server/contract.ts              what state each view can show, which events the server handles
```

Two commands:

- `luxel build` compiles (add `--json` for machine-readable diagnostics).
- `luxel dev` builds, serves, rebuilds on save and reloads the page.

## Components

| Component | What it is | Key props |
|---|---|---|
| `View` | The root, one per file | `title`, `dataClass` (required: a security decision), `version`, `as`, `className` |
| `Stack`, `Row` | Groups. Layout comes from your stylesheet | `as` (`main`, `section`, `header`, `footer`, `div`, `p`, `form`, `span`), `className` |
| `Text` | Static text, or server state with `bind` | `id`, `bind`, `as` (`h1`, `h2`, `p`, `span`, `strong`), `label` (money) |
| `Field` | An input; its value goes with the action of its form | `name`, `label`, `type` (`text`, `decimal`, `password`), `placeholder`, `autoComplete`, `maxLength`, `required` |
| `Action` | A button that sends a server event | `id`, `event`, `status`, `busyLabel`, `onSuccess` (`clear`, `focus`), `fields` |
| `Collection` | A keyed, dynamic list of server items | `bind`, `itemKey`, `maxItems` (required), `label`; the child is the item template |
| `Status` | Where errors and confirmations appear | `id`, `errorClassName`, `successClassName` |

Every component has full TypeScript types and JSDoc, so your editor autocompletes props and flags
mistakes, as with React. Your `tsconfig.json` needs `"jsx": "react-jsx"` and
`"jsxImportSource": "@luxel/ui"`. The `<div>` and `<button>` HTML elements are type errors: there
are no intrinsic elements.

**Collections are dynamic.** The items arrive in the server state, up to `maxItems`. The child
is a function of the item, and it runs once, at build time, with placeholders:

```tsx
<Collection bind="panel.devices" itemKey="id" maxItems={30} className="devices__grid">
  {(device) => <Action event="device.select" param={device.id} className="device">{device.label}</Action>}
</Collection>
```

You can place `{device.label}` and `param={device.id}`. You cannot compute with them: no
`` `${device.label}!` ``, no `device.label.toUpperCase()`. The text belongs to the server, so
format it there.

## What you can use at build time

You can use whatever the build can evaluate:

- imports of your own files and of static data;
- constants;
- your own helper components (plain functions);
- `.map()` over arrays;
- fragments;
- `cond && <X />`.

The compiler runs each view twice. If the two results differ (because of `Date.now()` or
`Math.random()`), the build fails: the same input must give the same bytes.

## What is different from React, and why

| In React | In Luxel | Why |
|---|---|---|
| `useState`, `useEffect`, other hooks | None (`LUXEL-E003`) | The view runs once, at build time. There is no client component to keep state in |
| `onClick={() => …}` | `<Action event="…">` (`LUXEL-E001`) | Logic runs on the server (`defineEvent`, Sprint 6). The browser never decides anything about the business |
| Local UI changes in handlers | `onSuccess={{ clear, focus }}`, hover and focus from CSS | Local presentation is declared, so the runtime can apply it without app code |
| `<div>`, `<button>`, any HTML | `Stack`/`Row`, `Action`, `Field`… (`LUXEL-E004`) | The renderers accept a closed grammar: no HTML travels, no URL, no handler |
| `style={{…}}` | `className` (`LUXEL-E010`) | No inline styles under the strict CSP. Styles live in your stylesheet |
| Fetching data in components | `bind="path.in.contract"` | Data is server state. The bind path is checked against `server/contract.ts` and is never published |
| `key` on mapped children | `itemKey` on `<Collection>` (`LUXEL-E008`) and `maxItems` (`LUXEL-E029`) | Items are identified by the server's key, and every list declares its bound |
| Hydration | Resumption | The runtime attaches to the painted page. It creates no node and re-renders nothing |

Every mistake above has a stable diagnostic code, a location and a suggestion. The list is in
[`packages/compiler/DIAGNOSTICS.md`](../compiler/DIAGNOSTICS.md).

## How slot projection works

1. **Build.** For each view the compiler writes four outputs, all public, hashed and cacheable,
   with no user data:
   - **an HTML template:** the structure and fixed texts already written, each hole with data
     marked `data-s="<index>"`;
   - **a slot map:** per index, the zone, the kind (text, a closed-list attribute, status,
     collection), the state path and the escaping rule, plus the item template of each collection;
   - **the VSA 0.5 manifest**, which references the template and the slot map;
   - **the server-only event contract.**
2. **Request.** The server runs no component and computes no layout. It reads the view's state,
   puts each value into its slot, escaped (text as text; attributes only from a closed list), and
   adds a small resume block. The resume block holds the token, the version, the CSRF token and
   whatever no slot shows, never a text that is already in a slot. The page is complete when the
   HTML arrives. It is private (`Cache-Control: no-store`, `Vary: Cookie`).
3. **Browser.** The runtime (one shared, hashed file) finds the slots by index and reads back the
   state they show. It then listens by delegation. It creates no node for static parts and
   re-renders nothing. If you act before it is ready, your action is queued, not lost. Without
   JavaScript, the page still reads complete; actions need the runtime.
4. **Updates.** The server sends deltas, and only the affected slots change.

## Canvas (Luxel Visual)

Luxel Visual layouts are still written by hand, in `src/canvas/<id>.canvas.json`, with an SVG base
layer at `src/canvas/<id>.svg`. The compiler validates them against your view: every slot must
name a zone, and a warning flags any zone without a slot.

Deriving Canvas boxes from the same layout needs text metrics that match the browser's fonts.
That is not deterministic yet, so it is pending and not simulated. See ADR-012.
