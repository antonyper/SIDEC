# SIDEC Next.js frontend (commit 9a4dfc1, `frontend/`): feature inventory for the parity matrix

I read every page, component and lib file in the commit. All paths below are relative to `frontend/`. Endpoints are shown as the backend sees them: the browser calls `/api/<path>`, and `next.config.ts` rewrites that to `${BACKEND_URL ?? "http://localhost:8000"}/<path>`.

There is **no pagination, no column sorting, no toast library and no `Intl` or `toLocale*` call** anywhere. All feedback comes from four things:
- a red `.error-banner` `<p>`
- a redirect
- a list reload
- a `<dialog>` modal

The parity risks I found while reading are grouped in section 8 at the end.

---

## 0. Cross-cutting

### 0.1 Session and token (`lib/http.ts`, `lib/auth.ts`, `components/auth/AuthContext.tsx`)
- **SES-TOKEN-STORE**: the token is kept in `localStorage` under the key **`sidec_token`**. Any storage exception is swallowed: `getToken` returns null, and set/clear do nothing.
- **SES-HEADER**: every `apiGet`/`apiSend` call sends `Authorization: Bearer <token>` when a token exists. `Content-Type: application/json` is added only when there is a body.
- **SES-LOGIN**: `POST /auth/login` with `{username, password}`. The response is `{access_token, token_type, usuario}`. The client stores `access_token` and puts `usuario` into context.
- **SES-BOOT**: on mount, with no token, loading ends at once (user = null). With a token, the client calls `GET /auth/me`. If that fails, the user becomes null; the token is cleared only if the failure was a 401 (via the 401 path below).
- **SES-401**: when `parseResponse` sees a 401, it clears the token and dispatches `window` event **`sidec:auth-expired`**. AuthProvider listens for it, runs `cerrarSesion` (clear token, user = null, `router.push("/login")`), and the ApiError is still thrown to the page.
- **SES-EXPIRY**: the client does not decode the JWT or check its expiry. Expiry is detected only through a backend 401.
- **SES-GUARD**: once loading has finished:
  - no user and the path is not `/login` → `router.replace("/login")`
  - a user and the path is `/login` → `router.replace("/")`
- **SES-LOADING**: `AppShell` renders a full-screen `.auth-loading` with "Cargando…" while loading or while there is no user. On `/login` it renders the children with no shell.
- **SES-LOGOUT**: the "Cerrar sesión" button only clears the token on the client and pushes `/login`. It calls no backend endpoint.
- **SES-PDF-401-GAP**: the PDF fetches (`descargar*Pdf`, `imprimir*Pdf`) bypass `parseResponse`. A 401 on a PDF therefore does **not** trigger auth-expired; the user only sees "No se pudo generar el PDF."

### 0.2 Error handling (`lib/http.ts`)
- **ERR-PARSE**: the message is built in this order:
  1. `body.message` if it is a string
  2. if `body.detail` is an array: each item becomes `"<last loc>: <msg>"`, joined with `" | "`
  3. if `body.detail` is a string: that string
  4. otherwise `"Error <status>"`
- **ERR-NETWORK**: a rejected fetch (TypeError) is not an ApiError, so each page shows its own Spanish fallback text (listed per screen below).
- **ERR-204**: a 204 response resolves to `undefined`.

### 0.3 Formatting
- **FMT-MONEY**: money is shown as `S/ ${n.toFixed(2)}`, with no thousands separator.
  - The reports pages use a local helper `money()`.
  - Other pages inline the same format.
- **FMT-PCT**: percentages use `toFixed(0)` plus `%`. Guía `porcentaje_cobro` is shown raw plus `%`.
- **FMT-DATE**: dates are shown **raw as the ISO `YYYY-MM-DD` string** from the API, with no locale formatting. The only exception is the dashboard month label `formatMes`, which turns `"YYYY-MM"` into e.g. `"Ene 2025"` using `MESES = Ene…Dic`.
- **FMT-TODAY**: `hoy()` is `new Date().toISOString().slice(0,10)`, i.e. the **UTC** date. It is used in guías/nueva, liquidaciones/nueva, por-agencia and both inventario pages. The reports' `iso()` helper is UTC too. In Peru (UTC-5) the default date can be one day ahead in the evening.
- **FMT-LANG**: the UI is Spanish only (`<html lang="es">`). There is no i18n.

### 0.4 Metadata and assets
- **META-TITLE** (`app/layout.tsx`):
  - title "SIDEC — validación"
  - description "Sistema de distribución y consignación"
  - applicationName "SIDEC"
  - `appleWebApp {capable:true, title:"SIDEC"}`
- **META-MANIFEST** (`app/manifest.ts`):
  - name and short_name "SIDEC", same description
  - start_url "/", display "standalone"
  - background_color `#f5f7fb`, theme_color `#1f7a3d`
  - no icons array
- **META-FAVICON**: `app/favicon.ico` is 25931 bytes, which looks like the stock Next favicon. The files in `public/*.svg` are the unused create-next-app defaults.
- **META-THEME** (`app/globals.css`):
  - Tailwind v4 import, but the styling is hand-written CSS classes
  - font: 18px Arial
  - green palette: `--blue:#1f7a3d` (named "blue" but green), `--blue-dark:#14532a`, `--blue-light:#e3f5e9`
  - badges: `badge-ok`, `badge-off`, `badge-warn`, `badge-info`
- **META-RESPONSIVE**: below 900px the sidebar becomes a horizontal scroll row and **`.sidebar-user` and `.sidebar-foot` are hidden**, so the logout button is not visible on mobile. Two-column forms collapse to one column.
- **META-PRINT**: `@media print` hides `.sidebar`, `.row-actions` and `.toolbar`.

### 0.5 Shared UI components
- **UI-CONFIRM** (`components/ui/ConfirmDialog.tsx`): a native `<dialog>` with a title and optional description. Buttons are cancel ("Cancelar") and confirm (default "Confirmar"); the confirm button uses `btn-danger` when `danger` is set. Esc calls onCancel.
- **UI-MODAL** (`components/ui/Modal.tsx`): a `<dialog>` with an h2 title. Esc calls onClose. There is no close-X button.
- **UI-PAGEHEADER** (`components/ui/PageHeader.tsx`): this is the "top bar". It shows an h1 title, an uppercase crumb subtitle and a right-hand action area. It does not show the user.
- **UI-SEARCHSELECT** (`components/ui/SearchSelect.tsx`):
  - a text input with a dropdown, filtered client-side by case-insensitive substring of the label
  - "Sin resultados." when nothing matches
  - typing clears the selected value
  - clicking outside restores the selected label
  - `required` applies only while no value is set
  - dropdown max-height is 240px
- **UI-BARCHART** (`components/ui/BarChart.tsx`):
  - pure CSS bars with data `{label, value, color?, href?}` (`href` is unused)
  - **horizontal** (default): 160px label column, track, 90px value column
  - **vertical**: 240px tall, value shown above each bar
  - bar size is `max(value/max*100, 2)%`
  - empty data renders null
  - default colour `var(--blue)`
- **UI-ICONS** (`components/ui/icons.tsx`): `DescargarIcon` and `ImprimirIcon` SVGs.

### 0.6 PDF helpers
- **PDF-DOWNLOAD**: `fetch` with the Bearer header, then a blob, then an object URL, then a hidden `<a download=...>` click, then the URL is revoked. Non-OK responses throw `ApiError("No se pudo generar el PDF.")`.
- **PDF-PRINT** (`lib/pdf.ts` `imprimirPdfBlob`): loads the blob into a hidden 0×0 fixed iframe. On load it calls `focus()` and `print()`. It cleans up (removes the iframe and revokes the URL) on the next window `focus` event.

---

## 1. Global shell (`components/layout/AppShell.tsx`, `Sidebar.tsx`, `nav-items.ts`)
- **SHELL-BRAND**: a link to `/` with an "SD" tile, "SIDEC", and the sub-line "Distribución y consignación".
- **SHELL-NAV**: the items, in order (icon + label):

  | Icon | Label | Route | Roles |
  |---|---|---|---|
  | ⌂ | Inicio | `/` | all |
  | ▤ | Guías | `/guias` | all |
  | ✓ | Liquidaciones | `/liquidaciones` | all |
  | $ | Cobranzas | `/cobranzas` | all |
  | ▦ | Inventario | `/inventario` | all |
  | ● | Agencias | `/agencias` | all |
  | ◇ | Productos | `/productos` | all |
  | ▥ | Reportes | `/reportes` | **ADMIN only** |
  | ☺ | Usuarios | `/usuarios` | **ADMIN only** |

- **SHELL-NAV-ACTIVE**: `/` is active only on an exact match. Other items are active when the path `startsWith(href)`, and get `aria-current="page"`.
- **SHELL-USER**: shows `usuario.nombre` and the role label "Administrador" or "Operador".
- **SHELL-LOGOUT**: a "Cerrar sesión" button (see SES-LOGOUT).
- **SHELL-FOOT**: "v1.0 · uso interno".
- **ROLE-NO-PAGE-GUARD**: no page checks the role. An OPERADOR can open `/reportes`, `/reportes/*` and `/usuarios` by typing the URL; only the backend can block them. The Home "Reportes" card is also shown to every role.

## 2. `/login` (`app/login/page.tsx`)
- **LOGIN-FORM**:
  - brand block: "SD", "SIDEC", "Distribución y consignación"
  - field "Usuario": text, required, autofocus
  - field "Contraseña": password, required
  - no client-side validation beyond HTML `required`
- **LOGIN-SUBMIT**: the button reads "Ingresar", or "Ingresando…" and disabled while sending. It calls `POST /auth/login` and then `router.replace("/")`.
- **LOGIN-ERROR**: an error banner shows the ApiError message from the backend, or "No se pudo iniciar sesión." for non-API errors.
- **LOGIN-REDIRECT-IF-AUTH**: a logged-in user who visits `/login` is redirected to `/`.

## 3. `/` Home (`app/page.tsx`)
- **HOME-HEADER**: PageHeader "Panel principal", crumb "SIDEC". The hero shows "Panel principal" and "¿Qué necesitas hacer? Selecciona una opción para empezar."
- **HOME-CARDS**: a 3-column grid (1 column on mobile) of cards, each with icon, title and text:
  - Guías: "Crear y consultar entregas"
  - Liquidaciones: "Registrar devoluciones"
  - Cobranzas: "Registrar y consultar pagos"
  - Inventario: "Consultar existencias"
  - Agencias: "Gestionar agencias"
  - Productos: "Gestionar productos"
  - Reportes: "Ver el estado del negocio" (shown to all roles)
- The page makes no API calls.

## 4. `/agencias` (`app/agencias/page.tsx`)
The list and the form share one route, switched by `vista` state.
- **AG-LIST-HEADER**: title "Agencias", subtitle "{n} registradas". Actions:
  - "Ver reporte" (ghost link to `/reportes/desempeno-agencias`), **ADMIN only**
  - "+ Nueva agencia"
- **AG-LIST-COLS**: Código, Nombre, Propietario, Agente, Teléfono, Estado, then an actions column. Null values show "—". Estado is a badge: "Activa" (ok) or "Inactiva" (off).
- **AG-LIST-SEARCH**: input with placeholder "Buscar por nombre". Search is **server-side** via `GET /agencias?nombre=…&estado=…`. It runs on Enter or on the "Buscar" button, not as you type.
- **AG-LIST-FILTER-ESTADO**: select with "Todos los estados", "Activas" (ACTIVO), "Inactivas" (INACTIVO). Changing it reloads at once.
- **AG-LIST-SORT**: client-side stable sort with ACTIVO rows first. There is no other sorting.
- **AG-LIST-STATES**:
  - loading: "Cargando agencias…" (only while the list is empty)
  - empty: "No se encontraron agencias."
  - error: banner with the API message or "No se pudo cargar la lista de agencias."
- **AG-FORM** (heading "Nueva agencia" or "Editar agencia", crumb "Agencias"):
  - "Nombre *": text, required. Client check: trimmed and non-empty, else "El nombre es obligatorio."
  - "Propietario", "Agente", "Teléfono", "Dirección": optional text
  - buttons "Cancelar" (back to the list) and "Guardar" ("Guardando…" while saving)
- **AG-CREATE**: `POST /agencias` with `{nombre, propietario, agente, telefono, direccion}`. Empty strings are sent as `""`.
- **AG-EDIT**: `PUT /agencias/{id}`. The form is prefilled from the list row. **Dirección is always prefilled as `""`** because the list item has no `direccion`, so saving an edit sends `direccion:""` (likely overwriting the stored address).
- **AG-SAVE-OK**: on success the list reloads and the view returns to the list. There is no toast.
- **AG-SAVE-ERR**: banner inside the form with the API message or "No se pudo guardar la agencia."
- **AG-TOGGLE** (row button "Dar de baja" or "Reactivar"):
  - Confirm for an ACTIVO agency:
    - title `¿Dar de baja a "{nombre}"?`
    - description "La agencia dejará de aparecer como disponible para nuevas guías."
    - confirm "Dar de baja" (danger)
  - Confirm for an inactive agency:
    - title `¿Reactivar "{nombre}"?`
    - description "La agencia volverá a estar disponible para nuevas guías."
    - confirm "Reactivar"
  - Endpoints: `PATCH /agencias/{id}/dar-baja` or `PATCH /agencias/{id}/reactivar`. The list reloads afterwards.
  - Error: "No se pudo actualizar el estado."
- **AG-DELETE** (row button "🗑️ Eliminar", danger, tooltip "Eliminar agencia"):
  - Confirm:
    - title `¿Eliminar "{nombre}"?`
    - description "La agencia dejará de aparecer en el sistema, pero se conserva en el historial de guías y liquidaciones. Esta acción no se puede deshacer desde la web."
    - confirm "Eliminar" (danger)
  - Endpoint: `DELETE /agencias/{id}`, then the list reloads.
  - Error: "No se pudo eliminar la agencia."
- **AG-ROLE**: Editar, Dar de baja/Reactivar and Eliminar are visible to **both roles**. Only "Ver reporte" is limited to ADMIN.
- Unused lib functions: `obtenerAgencia` (`GET /agencias/{id}`) is used only by guía detail. The `propietario` filter exists in the lib but has no UI.

## 5. `/productos` (`app/productos/page.tsx`)
The list and the form share one route.
- **PR-LIST-HEADER**: title "Productos", subtitle "{n} registrados". Actions:
  - "Ver reporte" (link to `/reportes/por-producto`), **ADMIN only**
  - "+ Nuevo producto"
- **PR-LIST-COLS**: Código, Nombre, Categoría, Precio (right-aligned, `S/ x.xx` or "—"), Estado (badge "Activo" or "Inactivo"), then actions.
- **PR-LIST-SEARCH**: placeholder "Buscar por nombre o categoría". Search is **server-side** via `GET /productos?buscar=…&estado=…`. It runs on Enter or the "Buscar" button, and clearing the input to empty reloads at once.
- **PR-LIST-FILTER-ESTADO**: "Todos los estados", "Activos", "Inactivos". Changing it reloads.
- **PR-LIST-SORT**: none; rows keep the server order.
- **PR-LIST-STATES**:
  - loading: "Cargando productos…" (replaces the table every time it loads)
  - empty: "No se encontraron productos."
  - error: "No se pudo cargar la lista de productos."
- **PR-FORM** (heading "Nuevo producto" or "Editar producto"):
  - "Nombre *": required, trimmed. Message: "El nombre es obligatorio."
  - "Categoría": optional
  - "Precio *": number, step 0.01, min 0, HTML-required. Empty is held as `undefined`.
  - Buttons "Cancelar" and "Guardar"/"Guardando…"
- **PR-CREATE**: `POST /productos` with `{nombre, categoria, precio}`.
- **PR-EDIT**: `PUT /productos/{id}`, prefilled from the row.
- **PR-SAVE**: on success the list reloads and the view returns to the list. Error: "No se pudo guardar el producto."
- **PR-TOGGLE**:
  - Confirm for an ACTIVO product:
    - title `¿Dar de baja "{nombre}"?`
    - description "El producto dejará de estar disponible para nuevas guías."
    - confirm "Dar de baja" (danger)
  - Confirm for an inactive product:
    - title `¿Reactivar "{nombre}"?`
    - description "El producto volverá a estar disponible para nuevas guías."
    - confirm "Reactivar"
  - Endpoints: `PATCH /productos/{id}/dar-baja` or `PATCH /productos/{id}/reactivar`.
  - Error: "No se pudo actualizar el estado."
- **PR-DELETE**:
  - Confirm:
    - title `¿Eliminar "{nombre}"?`
    - description "El producto dejará de aparecer en el sistema, pero se conserva en el historial de guías y liquidaciones. Esta acción no se puede deshacer desde la web."
    - confirm "Eliminar"
  - Endpoint: `DELETE /productos/{id}`.
  - Error: "No se pudo eliminar el producto."
- **PR-ROLE**: all row actions are available to both roles; only "Ver reporte" is ADMIN only.

## 6. `/usuarios` (`app/usuarios/page.tsx`)
The list and the form share one route. The sidebar hides it for OPERADOR, but the page has no guard of its own.
- **US-LIST-HEADER**: title "Usuarios", subtitle "{n} registrados". Action "+ Nuevo usuario".
- **US-LIST-COLS**: Nombre, Usuario, Rol ("Administrador" or "Operador"), Estado (badge "Activo" or "Inactivo"), then actions. Data comes from `GET /usuarios`. There is no search, filter or pagination.
- **US-LIST-STATES**:
  - loading: "Cargando usuarios…" (while the list is empty)
  - empty: "No se encontraron usuarios."
  - error: "No se pudo cargar la lista de usuarios."
- **US-FORM** (heading "Nuevo usuario" or "Editar usuario"):
  - "Nombre *": required
  - "Usuario *": required, **disabled when editing**
  - Password field:
    - label "Contraseña *" when creating (required)
    - label "Nueva contraseña (opcional)" when editing
  - "Rol *": select with "Operador" (OPERADOR, the default) and "Administrador" (ADMIN)
  - Messages:
    - "Nombre y usuario son obligatorios." (nombre or username blank after trim)
    - "La contraseña es obligatoria para un usuario nuevo." (password blank on create)
- **US-CREATE**: `POST /usuarios` with `{nombre, username, password, rol}`.
- **US-EDIT**: `PUT /usuarios/{id}` with `{nombre, rol, password?}`. The password is left out when empty.
- **US-SAVE**: on success the list reloads and the view returns to the list. Error: "No se pudo guardar el usuario."
- **US-TOGGLE**:
  - Confirm for an active user:
    - title `¿Dar de baja a "{nombre}"?`
    - description "El usuario ya no podrá iniciar sesión en el sistema."
    - confirm "Dar de baja" (danger)
  - Confirm for an inactive user:
    - title `¿Reactivar a "{nombre}"?`
    - description "El usuario podrá volver a iniciar sesión en el sistema."
    - confirm "Reactivar"
  - Endpoints: `PATCH /usuarios/{id}/dar-baja` or `PATCH /usuarios/{id}/reactivar`.
  - Error: "No se pudo actualizar el estado."
- There is no delete action for users.

## 7. Guías

### 7.1 `/guias` (`app/guias/page.tsx`)
- **GU-LIST-HEADER**: title "Guías", subtitle "{n} registradas". Actions:
  - **ADMIN only**: "Dashboard de cobranza" (link to `/reportes/dashboard-cobranza`) and "Detalle por agencia" (link to `/reportes/detalle-por-agencia`)
  - all roles: "+ Nueva guía" (link to `/guias/nueva`)
- **GU-LIST-DATA**: `GET /guias` and `GET /agencias` run in parallel. Agency names are resolved on the client, falling back to `Agencia #{id}`.
- **GU-LIST-COLS**:
  - N° Guía
  - Fecha (raw)
  - Agencia
  - Productos (number of lines, right-aligned)
  - Estado badge: EN_VENTA "En venta" (info), PENDIENTE_LIQUIDACION "Pendiente de liquidación" (warn), PARCIALMENTE_LIQUIDADA "Parcialmente liquidada" (warn), LIQUIDADA "Liquidada" (ok), ANULADA "Anulada" (off)
  - actions
- **GU-LIST-SEARCH**: **client-side**, filters as you type. Placeholder "Buscar por número o agencia". It is a substring match on `"{numero_guia} {agencia}"`.
- **GU-LIST-FILTER-ESTADO**: client-side select with "Todos los estados" plus the 5 labels.
- **GU-ROW-PDF**: icon button "Descargar PDF" calls `GET /guias/{id}/pdf` and downloads `guia-{numero_guia}.pdf`.
- **GU-ROW-PRINT**: icon button "Imprimir" calls the same endpoint and prints through the iframe. Both buttons are disabled while that row's PDF is in progress. Error: "No se pudo generar el PDF."
- **GU-ROW-LIQUIDAR**: a "Liquidar" link to `/liquidaciones/nueva?guia_id={id}`, shown only when the estado is EN_VENTA, PENDIENTE_LIQUIDACION or PARCIALMENTE_LIQUIDADA.
- **GU-ROW-VER**: a "Ver" link to `/guias/{id}`.
- **GU-LIST-STATES**:
  - loading: "Cargando guías…"
  - empty (also after filtering): "No se encontraron guías."
  - error: "No se pudo cargar la lista de guías."

### 7.2 `/guias/nueva` (`app/guias/nueva/page.tsx`)
- **GU-NEW-PREFILL**:
  - `GET /agencias?estado=ACTIVO`
  - `GET /productos?estado=ACTIVO`
  - `GET /guias/siguiente-numero` fills "N° de guía" (editable)
  - errors from these three calls are silently ignored
  - Fecha defaults to `hoy()`
  - one empty line to start: cantidad "1"
- **GU-NEW-FIELDS**:
  - "N° de guía *": text, required
  - "Fecha *": date, required
  - "Agencia *": SearchSelect over **active** agencies, placeholder "Escribe para buscar una agencia…"
  - "Observación": textarea, below the lines
- **GU-NEW-LINES** (section "Productos entregados"), columns:
  - Producto: SearchSelect over **active** products, placeholder "Escribe para buscar…". Choosing a product prefills Precio público from `producto.precio`.
  - Cantidad: number, min 1, required
  - Precio público: number with "S/" prefix, step 0.01, min 0, required
  - % Cobro agencia: number, step 0.01, min 0, max 100, placeholder "entre 0 y 100, ej. 20", required
  - Precio agencia: computed as precio × % / 100, shown `S/ x.xx` or "—"
  - "Quitar" (danger), shown only when there is more than one line
  - "+ Agregar producto" adds a line
- **GU-NEW-VALIDATION** (messages in order):
  1. "El número de guía es obligatorio."
  2. "Selecciona una agencia."
  3. "Agrega al menos un producto."
  4. "Completa producto, cantidad, precio y porcentaje de cobro en cada línea."
- **GU-NEW-SUBMIT**:
  - `POST /guias` with `{numero_guia (trimmed), fecha, agencia_id, observacion?, detalles:[{producto_id, cantidad, precio, porcentaje_cobro}]}`
  - success: **redirect to `/guias/{id}`**
  - error: banner with the API message or "No se pudo crear la guía."
  - button "Crear guía" ("Guardando…" while saving); "Cancelar" goes to `/guias`

### 7.3 `/guias/[id]` (`app/guias/[id]/page.tsx`)
- **GU-DET-LOAD**: `GET /guias/{id}`, then in parallel `GET /agencias/{agencia_id}`, `GET /productos` (all products) and `GET /agencias` (all agencies).
- **GU-DET-HEADER**: title "Guía {numero}" ("Guía" while loading), crumb "Guías". Actions:
  - "Volver": `router.back()`
  - "Imprimir": print the PDF
  - "Descargar PDF" ("Generando PDF…" while working): downloads `guia-{numero}.pdf`
  - "Editar": when estado ≠ ANULADA
  - "Liquidar": link, when estado is EN_VENTA, PENDIENTE_LIQUIDACION or PARCIALMENTE_LIQUIDADA
  - "Anular" (danger): when estado is EN_VENTA or PENDIENTE_LIQUIDACION, i.e. not LIQUIDADA, PARCIALMENTE_LIQUIDADA or ANULADA
  - "Reactivar": when estado = ANULADA
  - Role: every action is available to both roles.
- **GU-DET-CARDS**: stat cards Fecha, Agencia (name), Estado (badge). An "Observación" card appears only if there is an observation.
- **GU-DET-LINES**: table "Productos entregados" with these columns:
  - Producto (name from the product list, fallback `Producto #{id}`)
  - Cantidad
  - Precio público
  - % Cobro agencia (`{n}%`)
  - Precio agencia
  - "Liquidado en": for each active liquidación, a link "Liquidación #{id}" to `/liquidaciones/{id}` followed by "({fecha_liquidacion})", or "—"
- **GU-ANULAR**:
  - Confirm:
    - title "¿Anular la guía {numero}?"
    - description "Lo entregado en esta guía regresa al stock del almacén. Puedes reactivarla después si fue un error."
    - confirm "Anular guía" (danger)
  - Endpoint: **`DELETE /guias/{id}`**, then reload.
  - Error: "No se pudo anular la guía."
- **GU-REACTIVAR**:
  - Confirm:
    - title "¿Reactivar la guía {numero}?"
    - description "Vuelve a estado 'En venta' y lo que había regresado al stock sale de nuevo."
    - confirm "Reactivar guía"
  - Endpoint: `PATCH /guias/{id}/reactivar`, then reload.
  - Error: "No se pudo reactivar la guía."
- **GU-EDIT** (in-page form titled "Editar guía {numero}"):
  - "N° de guía *"
  - "Fecha *"
  - "Agencia *": **plain `<select>` over ALL agencies**, inactive ones included, with "Selecciona una agencia"
  - "Estado *": select of every estado **except ANULADA**
  - "Observación": textarea
  - Lines are the same as in Nueva, but Producto is a **plain select of ALL products** ("Selecciona…") and % has placeholder "entre 0 y 100". Existing lines carry `detalle_guia_id`.
  - Validation messages:
    - "El número de guía es obligatorio."
    - "Selecciona una agencia."
    - "La guía debe tener al menos un producto."
    - the same per-line message as Nueva
  - Endpoint: `PUT /guias/{id}` with `{numero_guia, fecha, agencia_id, estado, observacion?, detalles:[{detalle_guia_id?, producto_id, cantidad, precio, porcentaje_cobro}]}`. On success it leaves edit mode and reloads.
  - Error: "No se pudo guardar la guía."
  - Buttons "Cancelar" and "Guardar cambios"
- **GU-DET-STATES**:
  - loading: "Cargando…"
  - not found: "No se encontró la guía."
  - error: "No se pudo cargar la guía."
  - PDF error: "No se pudo generar el PDF."

## 8. Liquidaciones

### 8.1 `/liquidaciones` (`app/liquidaciones/page.tsx`)
- **LQ-LIST-HEADER**: title "Liquidaciones", subtitle "{n} registradas". Actions:
  - "Ver reporte": link to `/reportes/cobranzas-por-periodo`, **shown to all roles** (no ADMIN check)
  - "Liquidar por agencia": link to `/liquidaciones/por-agencia`
  - "Liquidar una guía": link to `/guias`
- **LQ-LIST-COLS**:
  - Fecha
  - Guía: link "Ver guía #{guia_id}" (shows the id, not the guía number)
  - Observación ("—" if empty)
  - Estado badge: LIQUIDADO "Liquidado" (ok), ANULADA "Anulada" (off)
  - actions
  - Data comes from `GET /liquidaciones`. There is no search, filter or pagination.
- **LQ-ROW-PDF / LQ-ROW-PRINT**: `GET /liquidaciones/{id}/pdf`. Download is named `liquidacion-{id}.pdf`; print goes through the iframe.
- **LQ-ROW-VER**: link to `/liquidaciones/{id}`.
- **LQ-LIST-STATES**:
  - loading: "Cargando liquidaciones…"
  - empty: "No hay liquidaciones todavía. Empieza desde el módulo de Guías." (with a link to `/guias`)
  - error: "No se pudo cargar la lista de liquidaciones."

### 8.2 `/liquidaciones/nueva` (`app/liquidaciones/nueva/page.tsx`)
- **LQ-NEW-WRAP**: wrapped in Suspense with fallback "Cargando…".
- **LQ-NEW-GUIA**:
  - "Guía a liquidar *": select built from `GET /guias`, filtered on the client to EN_VENTA, PENDIENTE_LIQUIDACION or PARCIALMENTE_LIQUIDADA
  - option text "{numero_guia} — {fecha}", plus "Selecciona una guía"
  - prefilled from the query string `?guia_id=`
  - choosing a guía calls `GET /liquidaciones/guia/{id}`, showing "Cargando productos de la guía…" meanwhile; error "No se pudo cargar la guía seleccionada."
- **LQ-NEW-FIELDS**:
  - "Fecha *": date, default `hoy()`
  - "Observación": textarea
  - Text "Agencia: **{agencia}**"
- **LQ-NEW-LINES**, columns:
  - Producto
  - Entregado (cantidad)
  - Devoluciones: number input, min 0, max cantidad, default "0"
  - Vendido: max(cantidad − devuelta, 0)
  - % Venta: vendido / entregado
  - Precio: `S/ d.precio`, read-only
  - % Cobro agencia: editable, default `porcentaje_cobro`. Editing it **recomputes** Precio a liquidar as `precio × pct / 100`, rounded to 2 decimals.
  - Precio a liquidar: editable, "S/" prefix, default `precio_a_liquidar`
  - Subtotal: vendido × precio a liquidar
  - "Quitar": excludes the line. It is shown even when only one line is left. There is no way to undo except choosing the guía again.
  - When every line has been removed: "Quitaste todos los productos. Agrega al menos uno para continuar."
- **LQ-NEW-TOTALS**:
  - stat card "Total a cobrar" (`S/`)
  - "Pago a cuenta (opcional)": number, min 0, max total, placeholder "Dejar vacío si se cobra todo"
- **LQ-NEW-VALIDATION**: "Selecciona una guía para liquidar." and "Selecciona al menos un producto para liquidar." The submit button is also disabled when no guía is loaded or no lines remain.
- **LQ-NEW-SUBMIT**:
  - `POST /liquidaciones` with `{fecha, guia_id, observacion?, detalles:[{detalle_guia_id, cantidad_devuelta, precio_a_liquidar}], pago_a_cuenta?}`
  - `porcentaje_cobro` is **not** sent
  - success: **redirect to `/liquidaciones/{id}`**
  - error: "No se pudo crear la liquidación."
  - buttons "Crear liquidación"/"Guardando…" and "Cancelar" (goes to `/liquidaciones`)

### 8.3 `/liquidaciones/por-agencia` (`app/liquidaciones/por-agencia/page.tsx`)
- **LQA-FIELDS**:
  - "Agencia *": SearchSelect over `GET /agencias?estado=ACTIVO`
  - "Fecha de liquidación *": default today
  - "Observación (se aplica a todas las liquidaciones de este lote)"
- **LQA-LOAD**: choosing an agency calls `GET /guias`, filters on the client to that agency with estado EN_VENTA, PENDIENTE_LIQUIDACION or PARCIALMENTE_LIQUIDADA, then calls `GET /liquidaciones/guia/{id}` **for each guía in parallel**. Guías with no lines are dropped.
- **LQA-STATES**:
  - loading: "Cargando guías pendientes de la agencia…"
  - no agency chosen: "Selecciona una agencia para ver sus guías pendientes de liquidación."
  - nothing pending: "Esta agencia no tiene guías pendientes de liquidación."
  - error: "No se pudieron cargar las guías de la agencia."
- **LQA-CARD** (one card per guía):
  - heading "{numero_guia} — {fecha}"
  - "Quitar guía" (danger, removes it from the batch)
  - the same line table as 8.2; per-line "Quitar" shows only when the guía has more than one line
  - per-guía "Total a cobrar" and "Pago a cuenta (opcional)"
  - "Guardando…" text while that guía is being posted
  - inputs are disabled once the guía has been liquidated
  - if every line is removed: "Quitaste todos los productos de esta guía."
- **LQA-SUMMARY**: stat cards "Guías a liquidar" (count) and "Total general a cobrar".
- **LQA-SUBMIT**: button "Liquidar {N} guía(s)" ("Liquidando…" while working). It is disabled while saving or when nothing is pending.
  - Guías are posted **one at a time** with `POST /liquidaciones`; guías already marked ok are skipped, so the button can be used to retry.
  - Each guía gets a result:
    - ok: badge "Liquidada" plus a "Ver liquidación" link
    - error: off badge with the API message or "No se pudo liquidar esta guía."
    - a guía with no lines left fails with "Quitaste todos los productos de esta guía."
  - There is no redirect. "Volver" goes to `/liquidaciones`.

### 8.4 `/liquidaciones/[id]` (`app/liquidaciones/[id]/page.tsx`)
- **LQ-DET-LOAD**:
  1. `GET /liquidaciones/{id}`
  2. `GET /cobranzas/liquidacion/{id}` (an error here is ignored and the cobranza is treated as null)
  3. in parallel: `GET /guias/{guia_id}` (for the number and line prices) and `GET /productos`
- **LQ-DET-HEADER**: title "Liquidación #{id}". Actions:
  - "Volver": link to `/liquidaciones`
  - "Imprimir"
  - "Descargar PDF" ("Generando PDF…")
  - "Anular" (danger), only when estado = LIQUIDADO
  - Role: available to all roles.
- **LQ-DET-CARDS**:
  - Fecha
  - Guía: link "Ver guía {numero}" (falls back to `#id`)
  - Estado badge
  - Cobranza badge if a cobranza exists: PENDIENTE "Pendiente" (warn), COBRADO "Cobrado" (ok), ANULADA "Anulada" (off)
- **LQ-DET-COBRANZA** card "Cobranza" with three values:
  - "Monto total"
  - "A cuenta" when there is a pending balance, otherwise "Pagado" (monto_pagado)
  - "Saldo pendiente" when pending, otherwise "Pendiente" (monto_pendiente)
  - button "Gestionar en Cobranzas" (link to `/cobranzas`)
- **LQ-DET-LINES**: table "Detalle" with columns:
  - Producto
  - Precio público
  - Precio agencia (precio × % / 100 from the guía line)
  - Cantidad entregada (vendida + devuelta)
  - Vendido
  - Devoluciones
  - % Venta
  - Total
- **LQ-ANULAR**:
  - Confirm:
    - title "¿Anular la liquidación #{id}?"
    - description "También se anulará la cobranza asociada. Esta acción no se puede deshacer."
    - confirm "Anular liquidación" (danger)
  - Endpoint: `PATCH /liquidaciones/{id}/anular`, then reload.
  - Error: "No se pudo anular la liquidación."
- **LQ-DET-STATES**:
  - loading: "Cargando…"
  - not found: "No se encontró la liquidación."
  - error: "No se pudo cargar la liquidación."

## 9. `/cobranzas` (`app/cobranzas/page.tsx`)
- **CB-HEADER**: title "Cobranzas", subtitle "{n} registradas". Actions "Dashboard de cobranza" (link to `/reportes/dashboard-cobranza`) and "Ver reporte" (link to `/reportes/deuda-pendiente`). Both are **shown to all roles**.
- **CB-KPI**: stat card "Deuda pendiente total" is the sum of `monto_pendiente` over all non-ANULADA cobranzas. It ignores the estado filter.
- **CB-FILTER**: client-side select with "Todos los estados", "Pendiente", "Cobrado", "Anulada". Data comes from `GET /cobranzas`.
- **CB-COLS**:
  - Liquidación: link "Liquidación #{id}"
  - Agencia (`agencia_nombre` or "—")
  - Monto, Pagado, Pendiente (`S/`)
  - Estado badge
  - actions
- **CB-PAGO**:
  - The "Registrar pago" row button appears only when estado is PENDIENTE.
  - It opens the Modal "Registrar pago", sub-text "Liquidación #{id}".
  - Field "Monto total pagado (de S/ {monto})": number, step 0.01, min 0, max monto, required. It is prefilled with the current `monto_pagado`.
  - Endpoint: `PUT /cobranzas/{id}` with `{monto_pagado}`. The value is the **cumulative** amount paid, not an increment.
  - Success: the modal closes and the list reloads.
  - Error: shown **inside the modal** ("No se pudo registrar el pago."); the page banner is hidden while the modal is open.
  - Buttons "Cancelar" and "Guardar"/"Guardando…"
- **CB-STATES**:
  - loading: "Cargando cobranzas…"
  - empty: "No se encontraron cobranzas."
  - error: "No se pudo cargar la lista de cobranzas."
- `obtenerCobranza` (`GET /cobranzas/{id}`) exists in the lib but is unused.

## 10. Inventario

### 10.1 `/inventario` (`app/inventario/page.tsx`)
- **IN-HEADER**: title "Inventario", subtitle "{n} productos". Actions "Ver reporte" (link to `/reportes/por-producto`, **all roles**) and "+ Registrar movimiento".
- **IN-DATA**: `GET /inventario` and `GET /productos?estado=ACTIVO` (the latter for the modal).
- **IN-SEARCH**: client-side, placeholder "Buscar producto". It matches the product name only.
- **IN-COLS**:
  - Código
  - Producto
  - Stock actual: badge, ok when greater than 0, otherwise off
  - "Ver" link to `/inventario/{producto_id}`
- **IN-MOV-MODAL** ("Registrar movimiento"):
  - "Producto *": select of active products, "Selecciona…"
  - "Tipo de movimiento *": options **Ingreso (INGRESO, default)** and **Stock inicial (STOCK_INICIAL)** only
  - "Cantidad *": number, min 1
  - "Fecha *": default today
  - "Observación": textarea
  - Client message: "Selecciona un producto e ingresa la cantidad."
  - Endpoint: `POST /inventario/movimientos` with `{producto_id, tipo, cantidad, fecha, observacion?}`. Success closes the modal and reloads.
  - Error inside the modal: "No se pudo registrar el movimiento."
- **IN-STATES**:
  - loading: "Cargando inventario…"
  - empty: "No se encontraron productos."
  - error: "No se pudo cargar el inventario."

### 10.2 `/inventario/[id]` (`app/inventario/[id]/page.tsx`)
- **IN-DET-LOAD**: `GET /productos/{id}` and `GET /inventario/{id}/movimientos`.
- **IN-DET-HEADER**: title "Movimientos — {producto}", crumb "Inventario". Actions "Volver" (link to `/inventario`) and "+ Registrar movimiento".
- **IN-DET-COLS**:
  - Fecha
  - Tipo: STOCK_INICIAL "Stock inicial", INGRESO "Ingreso", SALIDA_GUIA "Entrega a agencia", DEVOLUCION "Devolución"
  - Cantidad: signed and coloured; "+" in green for STOCK_INICIAL, INGRESO and DEVOLUCION, "−" in red for SALIDA_GUIA
  - Observación
  - Action: "Editar" when `editable` is true, otherwise grey text "Automático"
- **IN-DET-MODAL**: titled "Editar movimiento", or "Registrar movimiento — {producto}" when creating. Fields are Tipo (Ingreso / Stock inicial), Cantidad (min 1), Fecha and Observación. There is no client-side message beyond HTML `required`.
  - Create: `POST /inventario/movimientos` with `producto_id` = the route id.
  - Edit: `PUT /inventario/movimientos/{mov_id}` with `{tipo, cantidad, fecha, observacion?}`.
  - Error: "No se pudo guardar el movimiento."
- **IN-DET-STATES**:
  - loading: "Cargando…"
  - not found: "No se encontró el producto."
  - empty: "Este producto no tiene movimientos registrados."
  - error: "No se pudo cargar el registro de movimientos."

## 11. `/reportes` index (`app/reportes/page.tsx`)
Title "Reportes", crumb "Vista general del negocio". Grouped link cards (name / description):

- **General**
  - Dashboard de cobranza: "Guías por vencer y deuda pendiente, todo en un solo lugar."
  - Detalle por agencia: "Productos entregados por agencia con estimado (50% precio agencia)."
  - Distribución: "Matriz de cantidad entregada por agencia y producto."
  - Resumen por período: "Vista general del negocio en un rango de fechas."
- **Guías**
  - Resumen de guías: "Cantidad de guías por estado."
- **Cobranzas**
  - Cobranzas por período: "Cobranzas generadas en un rango de fechas."
  - Deuda pendiente: "Cobranzas con saldo por cobrar."
- **Agencias**
  - Reporte de agencias: "Directorio con totales de guías."
  - Desempeño de agencias: "Ventas, cobros y deuda pendiente por agencia."
  - Ranking de agencias por % de venta: "Qué agencias venden más y cuáles devuelven más."
- **Productos**
  - Reporte por producto: "Entregado, vendido, ingresos y stock."

**RP-HIDDEN-VARIANTS**: five variants are reachable only by URL and are not linked here: `guias-pendientes`, `guias-pendientes-liquidacion`, `kardex-inventario`, `guias-por-vencer`, `top-agencias-productos`.

## 12. `/reportes/dashboard-cobranza` (`app/reportes/dashboard-cobranza/page.tsx`)
- **DC-LOAD**: `GET /reportes/deuda-pendiente` and `GET /reportes/detalle-por-agencia` (no date range) in parallel. Error: "No se pudo cargar el dashboard." Loading: "Cargando…". Header action "Volver a reportes".
- **DC-DERIVED**: every detalle line gets `dias = floor((now − fecha at local 00:00) / 86400000)`. All aggregation below is client-side.
- **DC-KPI-1** "Estimado 50% total" = `detalle.total_general`.
- **DC-KPI-2** "Deuda por cobrar" = `deuda.total_pendiente`, or "—".
- **DC-KPI-3** "Guías vencidas (30 días)" = number of distinct `guia_id` on lines with dias > 30. Shown in red (`--off-fg`) when above 0.
- **DC-KPI-4** "Estimado 50% guías vencidas" = sum of `x_estimado` on lines with dias > 30. Red when above 0.
- **DC-CHART-MES** "Estimado 50% por mes": **vertical** BarChart of `x_estimado` grouped by `fecha.slice(0,7)`, ascending, labelled e.g. "Ene 2025", values formatted as money. Empty: "No hay guías pendientes de liquidar."
- **DC-CHART-ESTADO** "Estimado por estado de guía": horizontal BarChart over EN_VENTA (`--blue`), PENDIENTE_LIQUIDACION (`--warn-fg`) and PARCIALMENTE_LIQUIDADA (`#c2820a`), zero values dropped. Labels are the full estado labels; values are `"S/ x.xx (NN%)"` as a percentage of the total estimate. Empty: same message as above.
- **DC-TABLE-AGENCIA** "Estimado por agencia": columns Agencia, N° Guías (distinct guías), N° Productos (distinct products), Monto estimado (`total_entregado`), sorted by amount descending. Empty: "No hay guías pendientes de liquidar."
- **DC-CHART-TOPDEUDA** "Top 10 agencias con más deuda": horizontal BarChart of `monto_pendiente` from the deuda items, summed per agency name, top 10, money format. Empty: "No hay deuda pendiente."
- No PDF on this page.

## 13. `/reportes/[reporte]`: the 15 variants (`app/reportes/[reporte]/page.tsx`, `lib/reportes.ts`)

### 13.1 Common behaviour
- **RP-COMMON**:
  - header: the title from `TITULOS` (fallback "Reporte"), crumb "Reportes", "Volver a reportes"
  - loading: "Cargando reporte…"
  - error: banner with the API message or "No se pudo cargar el reporte."
  - **any filter change refetches immediately**; stale responses are cancelled
  - unknown slug: error banner "Reporte no encontrado." plus empty state "Reporte no encontrado."
- **RP-DATE-FILTER** (variants marked "Fecha" below):
  - "Desde" and "Hasta" date inputs; empty means not sent
  - preset buttons:
    - "Semana actual": Monday to today
    - "Mes actual": the 1st to today
    - "Últimos 30 días": today − 29 to today
    - "Limpiar" (ghost): clears both dates
  - sent as `?desde=&hasta=`
  - default is no range
- **RP-SEARCH**: a client-side text filter, used by por-producto, desempeno-agencias and agencias.
  - placeholder "Buscar por código o producto…" (por-producto) or "Buscar por agencia…"
  - matches the name or the código, case-insensitive
- **RP-ESTADO-AG**: client-side select "Todos los estados" / "Solo activas" / "Solo inactivas", used by desempeno-agencias and agencias.
- **RP-PDF**: a "Descargar PDF" header button ("Generando PDF…" while working). It is a blob download with the Bearer header; error "No se pudo generar el PDF."
- Badge thresholds:
  - `%venta`: 60 or more ok, 40 or more warn, otherwise off
  - days pending: over 30 off, over 15 warn, otherwise ok

### 13.2 The variants

1. **RP-COBRANZAS-PERIODO**, `cobranzas-por-periodo`, "Cobranzas por período"
   - Endpoint: `GET /reportes/cobranzas-por-periodo?desde&hasta`
   - Filters: Fecha
   - Columns: Fecha, Agencia, Monto, Pagado, Pendiente, Estado (**raw enum text**)
   - Empty: "No hay cobranzas en el rango seleccionado."
   - Chart: none. PDF: none.
2. **RP-GUIAS-PENDIENTES**, `guias-pendientes`, "Guías pendientes"
   - Endpoint: `GET /reportes/guias-pendientes`
   - Filters: none
   - Columns: N° Guía (link to `/guias/{id}`), Fecha, Agencia, Estado (raw enum), Días transcurridos
   - Empty: "No hay guías en esta categoría."
   - Chart: none. PDF: none.
3. **RP-GUIAS-PEND-LIQ**, `guias-pendientes-liquidacion`, "Guías pendientes de liquidación"
   - Endpoint: `GET /reportes/guias-pendientes-liquidacion`
   - Same table and empty message as #2. Chart: none. PDF: none.
4. **RP-RESUMEN-GUIAS**, `resumen-guias`, "Resumen de guías"
   - Endpoint: `GET /reportes/resumen-guias`
   - Filters: none
   - KPIs: "Total de guías", "Valor total entregado" (money)
   - Table: Estado (raw enum), Cantidad
   - Chart: none. PDF: none.
5. **RP-DESEMPENO-AG**, `desempeno-agencias`, "Desempeño de agencias"
   - Endpoint: `GET /reportes/desempeno-agencias?desde&hasta`
   - Filters: Fecha, search, estado filter
   - Columns: Código, Agencia, Estado (badge "Activa" or "Inactiva"), Guías, Vendido, Cobrado, Deuda pendiente
   - Empty: "Sin datos."; nothing after filtering: "Ninguna agencia coincide con los filtros."
   - **PDF**: `GET /reportes/desempeno-agencias/pdf?desde&hasta`, saved as `desempeno-agencias.pdf`. The PDF uses the date range only, not the search or estado filters.
6. **RP-DEUDA**, `deuda-pendiente`, "Deuda pendiente"
   - Endpoint: `GET /reportes/deuda-pendiente`
   - Filters: none
   - KPI: "Total pendiente"
   - **Chart** "Antigüedad de la deuda": horizontal BarChart of the pending amount by `dias_pendiente` bucket, money format:

     | Bucket | Colour |
     |---|---|
     | "0-15 días" | `--ok-fg` |
     | "16-30 días" | `--warn-fg` |
     | "31-60 días" | `#c2410c` |
     | "Más de 60 días" | `--off-fg` |

   - Columns: Fecha, Guía (number linking to the guía), Agencia, Días (badge by threshold), Pendiente
   - Empty: "No hay deuda pendiente." (the KPI is still shown)
   - PDF: none.
7. **RP-POR-PRODUCTO**, `por-producto`, "Reporte por producto"
   - Endpoint: `GET /reportes/por-producto`
   - Filters: search only
   - Columns: Código, Producto, Entregado, Vendido, % Venta (badge), Ingresos, Stock actual
   - Empty: "Sin datos."; nothing after filtering: "Ningún producto coincide con la búsqueda."
   - **PDF**: `GET /reportes/por-producto/pdf`, saved as `reporte-por-producto.pdf`.
8. **RP-AGENCIAS**, `agencias`, "Reporte de agencias"
   - Endpoint: `GET /reportes/agencias`
   - Filters: search, estado filter
   - Columns: Código, Agencia, Propietario, Teléfono, Estado badge, Guías totales, Guías activas
   - Empty and filtered messages as #5.
   - **PDF**: `GET /reportes/agencias/pdf`, saved as `reporte-agencias.pdf`.
9. **RP-RESUMEN-PERIODO**, `resumen-periodo`, "Resumen por período"
   - Endpoint: `GET /reportes/resumen-periodo?desde&hasta`
   - Filters: Fecha
   - KPIs only: "Guías emitidas", "Valor entregado", "Total liquidado", "Total cobrado", "Total pendiente"
   - No table. Chart: none. PDF: none.
10. **RP-KARDEX**, `kardex-inventario`, "Kardex de inventario"
    - Endpoint: `GET /reportes/kardex-inventario?desde&hasta&producto_id`
    - Filters: product select ("Todos los productos" plus every product from `GET /productos`), Fecha
    - Columns: Fecha, Producto (link to `/inventario/{id}`), Tipo (label), Cantidad (red "−" for SALIDA_GUIA, otherwise green "+"), Observación
    - Empty: "No hay movimientos en el rango seleccionado."
    - Chart: none. PDF: none.
11. **RP-RANKING**, `ranking-agencias-venta`, "Ranking de agencias por % de venta"
    - Endpoint: `GET /reportes/ranking-agencias-venta?desde&hasta`
    - Filters: Fecha
    - **Chart** "% de venta por agencia": horizontal bars coloured by threshold, labelled "NN%"
    - Columns: Agencia, Entregadas, Vendidas, Devueltas, % Venta (badge)
    - Empty: "Sin datos para el rango seleccionado."
    - PDF: none.
12. **RP-POR-VENCER**, `guias-por-vencer`, "Guías por vencer"
    - Endpoint: `GET /reportes/guias-por-vencer`
    - Filters: none
    - Columns: N° Guía (link), Fecha, Agencia, Días transcurridos, Días restantes (badge: 0 or less off, 5 or less warn, otherwise ok)
    - Empty: "No hay guías en venta actualmente."
    - Chart: none. PDF: none.
13. **RP-DISTRIBUCION**, `distribucion`, "Distribución"
    - Endpoint: `GET /reportes/distribucion?desde&hasta&producto_id=…`; the `producto_id` parameter is **repeated** once per selected product
    - Filters:
      - card "Productos a mostrar" with one checkbox per product (all products)
      - buttons "Seleccionar todos" and "Ninguno (mostrar todos)"
      - Fecha
    - KPI: "Total distribuido" (number)
    - Pivot table:
      - first column "Agencia", sticky, green background
      - one column per product (count, or "—" for 0)
      - "Total" column
      - a footer "Total" row with per-column totals and the grand total
    - Empty: "No hay guías entregadas en el rango seleccionado."
    - Chart: none. PDF: none.
14. **RP-DETALLE-AG**, `detalle-por-agencia`, "Detalle por agencia"
    - Endpoint: `GET /reportes/detalle-por-agencia?desde&hasta`
    - Filters: Fecha
    - Five client-computed KPIs; each line's age is days since `fecha`, and each KPI sums `x_estimado`:
      - "En venta" (green): estado ≠ PARCIAL and dias < 25
      - "Próximas a vencer (25-30 días)" (warn): 25 ≤ dias ≤ 30
      - "Vencidas (+30 días)" (red): dias > 30
      - "Parcialmente liquidadas" (red): estado = PARCIAL
      - "Total estimado general" (blue): `total_general`
    - One card per agency:
      - heading "{codigo} — {agencia}" with "Total entregado: S/ …"
      - columns: N° Guía (link), Fecha, Producto, Estado (short-label badge: "En venta", "Pdte. liquidación", "Parcial", "Liquidada", "Anulada", with the full label as tooltip), Cantidad, Precio público, Precio agencia, 50% estimado
    - Empty: "No hay guías entregadas en el rango seleccionado."
    - **PDF**: `GET /reportes/detalle-por-agencia/pdf?desde&hasta`, saved as `detalle-por-agencia.pdf`.
15. **RP-TOP-AG-PROD**, `top-agencias-productos`, "Top 10 agencias por variedad de productos"
    - Endpoint: `GET /reportes/top-agencias-productos`
    - Filters: none
    - **Chart only**: a card with the same title and a horizontal BarChart of the first 10 rows, `cantidad_productos`, labelled "{n} productos"
    - Empty: "Sin datos."
    - PDF: none.

**PDF availability**: only #5, #7, #8 and #14 have a PDF. Separately, guía and liquidación PDFs are available from both their list and detail screens.

---

## 14. Role summary (ADMIN vs OPERADOR)
- **ROLE-NAV**: Reportes and Usuarios are hidden from OPERADOR.
- **ROLE-BTN-ADMIN-ONLY**:
  - Agencias "Ver reporte"
  - Productos "Ver reporte"
  - Guías "Dashboard de cobranza" and "Detalle por agencia"
- **ROLE-BTN-UNGATED** (shown to OPERADOR even though the targets are admin reports):
  - Liquidaciones "Ver reporte"
  - Cobranzas "Dashboard de cobranza" and "Ver reporte"
  - Inventario "Ver reporte"
  - Home "Reportes" card
- **ROLE-ACTIONS**: every CRUD, anular, reactivar, eliminar, payment and movement action is available to both roles on the client. Only the backend can block them.
- **ROLE-PAGE-GUARD**: none exist. Only login and logout are enforced on the client.

## 15. Parity risks seen while reading
1. Editing an agency wipes `direccion` (always sends `""`).
2. A 401 on any PDF request does not trigger auto-logout.
3. Default dates use UTC (`toISOString`).
4. Five report variants are not linked from the index page.
5. Raw enum estado text appears in cobranzas-por-periodo, guías-pendientes and resumen-guías.
6. The guía edit form uses plain selects that include inactive agencies and products, while the create form uses SearchSelect with active ones only.
7. The logout button is hidden below 900px.
8. Registrar pago sends the cumulative `monto_pagado`.
9. `porcentaje_cobro` on a liquidación is only a UI helper; it is never sent to the backend.
