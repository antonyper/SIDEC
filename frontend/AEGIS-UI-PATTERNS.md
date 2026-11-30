# Aegis UI patterns for SIDEC

Use `frontend/src/views/*.view.tsx` for semantic page structure and `frontend/src/styles.css` for visual design. The view compiler accepts Aegis components rather than arbitrary client components, so build layouts with `View`, `Stack`, `Row`, `Text`, `Field`, `Select`, `Collection`, `Action`, and `Status`.

## Forms

- Give every `Field` and `Select` a visible label. Use `required`, `maxLength`, and a specific `autoComplete` value where appropriate.
- Supply edit values through `server/bindings.mjs` as zone `{ value }` entries. The Aegis runtime paints those values when resuming the view and preserves text entered before resume.
- Keep authorization, object scope, version checks, and validation in the backend. Browser constraints help users but do not secure writes.
- Place a `Status` zone near the actions so save errors and success are visible in context.

## Data grids

- Use semantic `table`, `thead`, `tbody`, `tr`, `th`, and `td` elements through Aegis `Stack` and `Text`. A `Collection` can render `tbody` rows from bounded server data.
- Keep column headings and row actions visible. On narrow containers, present each row as a card with labels for fields whose headings are visually hidden.
- Use logical CSS properties and container queries so the grid responds to its available width, including when the navigation or surrounding layout changes.
- Keep search, filters, pagination, and totals server driven. Do not put session tokens or domain data in browser storage.

Run `npm run lint` and `npm run build` in `frontend/`, then test the rendered page at desktop and mobile widths. The compiler checks component use, policy limits, and the critical CSS budget; review any performance warning before release.
