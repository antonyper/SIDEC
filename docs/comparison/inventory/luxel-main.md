# SIDEC Luxel frontend: feature inventory for the parity matrix

All paths are relative to the repository root. Short names used in citations:
- **B** = `frontend/server/bindings.mjs`
- **C** = `frontend/server/contract.ts`
- **CFG** = `frontend/luxel.config.ts`
- **T** = `frontend/server/translations.mjs`
- **ES** / **EN** = `frontend/i18n/es.json` / `en.json`
- **CSS** = `frontend/src/styles.css`
- **V/x** = `frontend/src/views/x.view.tsx`
- **SVC** = `backend/app/services/aegis_service.py`
- **REPO** = `backend/app/repositories/aegis_repository.py`
- **RT** = `backend/app/api/v1/aegis_router.py`
- **SES** = `backend/app/api/v1/aegis_sessions.py`

Labels are written as "English / Spanish". The English text is the source string in the view; the Spanish comes from ES (static text) or T (backend data).

**Version caveat:** the main branch pins `@luxel-framework/*` to `0.1.0-beta.1` (`frontend/package.json:12-18`). The worktree `wt/luxel` pins `0.2.0-beta.2`. I read the cookie constants from installed copies of 0.1.0-beta.1 and 0.2.0-beta.2, and they are the same in both.

---

## 0. Global and cross-cutting

### Routing, views and configuration
- **GL-ROUTES**
  - Every view lives at `/dom/<view>`, and the Spanish variant at `/dom/<view>-es`. Each binding is registered twice, once as `<id>` and once as `<id>-es` (B:1280-1306).
  - Home is `/dom/dashboard` (CFG:45).
  - `/login` returns 302 to `/dom/login` or `/dom/login-es`, depending on language (`server/start.mjs` L24-27 in the file).
  - Any `/dom/<view>` requested while the language cookie is `es` returns 302 to `/dom/<view>-es`, keeping the query string.
  - The proxy answers anything under `/api` with 404.
- **GL-AUTHGATE**
  - Every view except login has `loginView: 'login'`, so an unauthenticated visit lands on login.
  - Login has `public: true, whenAuthenticated: 'dashboard'` (CFG:21-43).
- **GL-STREAM**: `agencies`, `agency-detail` and `collection-detail` have `stream: true` (CFG:23,34,37).
- **GL-TITLE**: the document title is the View title plus ` · SIDEC` (CFG:16).
- **GL-DATACLASS**: `collection-detail`, `collection-payment`, `users`, `user-detail` and `user-form` are `confidential`. All other views are `internal`.
- **GL-POLICY**: at most 30 collection items, 16 KiB payload, 11 KiB JS budget, and only contract events are allowed (CFG:46-54). `accessToken` is server-only (CFG:52).

### Session handling
- **GL-SESS-COOKIE**
  - Cookie name `__Host-luxel_session`, with `Path=/; HttpOnly; Secure; SameSite=Strict`.
  - `Max-Age` is the remaining lifetime of the session.
  - The value is 256 random bits in base64url (43 characters).
  - The server stores only `sha256("luxel-session:"+id)` (`@luxel-framework/gateway` `dist/src/session-store.js` L61, L65, L91).
  - Logout sends the cleared cookie with `Max-Age=0` (B:473-478).
- **GL-SESS-LIFETIME**
  - 8 hours (B:7). The backend rejects any lifetime over 8 hours (SES:59).
  - An hourly purge timer runs (`start.mjs`).
- **GL-SESS-JWT** (where the JWT lives)
  - The JWT never reaches the browser.
  - On login, the frontend POSTs `/aegis/v1/session/login` with the `X-Aegis-Service` header set to the service credential (B:117; RT:54-61).
  - The framework then opens a delegated session: `POST /aegis/v1/sessions/open` with `Authorization: Bearer <delegate secret>` (B:18-29).
  - The backend mints its own 8-hour JWT and stores it in table `aegis_sessions(key, user_id, access_token, created_at_ms, expires_at_ms)` (SES:69-75).
  - `validate` returns that token (SES:77-103). The frontend keeps it only in memory, in the `validatedSessions` Map, and attaches it as `Authorization: Bearer` on `/aegis/v1/views/*` and `/aegis/v1/events/*` (B:30-37, 96-130).
  - A session becomes invalid if the user is inactive or the role changed: the role in the token must match the user's current role (SES:93-99).
  - The delegate secret must be at least 32 characters (B:12).
- **GL-SESS-STATE**: per-session server state includes selections, filters, pages and the guide draft (B:64-84).

### Language and locale
- **GL-LANG**
  - Default language is **Spanish**: anything other than cookie `sidec_lang=en` resolves to `es` (`server/language.mjs` L1-5).
  - The cookie is `sidec_lang=<es|en>; Path=/; Max-Age=31536000; SameSite=Lax; HttpOnly`, plus `; Secure` in production.
  - Events `nav.language-es` and `nav.language-en` set the cookie and reload the same view in that language (B:1284-1293).
  - On authenticated views the switch requires a session; on login it is public (C:74-75).
- **GL-LANG-UI**
  - Both buttons are rendered: "Español" and "English".
  - CSS hides the button for the current language: `html[lang="es-PE"] .language-es, html[lang="en-US"] .language-en {display:none}` (CSS:86).
  - Locale tags are `en` → `en-US` and `es` → `es-PE`. Source language is English, and every view is translated to Spanish (CFG:4-15).
- **GL-I18N-MSG**
  - Backend messages, error messages and success texts are translated to Spanish through T (B:1296-1302; T:1-155).
  - Status enum labels: `ACTIVO` Active/Activo, `INACTIVO` Inactive/Inactivo, `PENDIENTE` Pending/Pendiente, `COBRADO` Collected/Cobrado, `ANULADA` Cancelled/Anulada, `EN_VENTA` In sale/En venta, `PENDIENTE_LIQUIDACION` Pending liquidation/Pendiente de liquidación, `PARCIALMENTE_LIQUIDADA` Partially liquidated/Parcialmente liquidada, `LIQUIDADA` Liquidated/Liquidada, `LIQUIDADO` Liquidated/Liquidado, `ADMIN` Administrator/Administrador, `OPERADOR` Operator/Operador (T:1-15, 59-69).
  - The filter label "Cancelled" becomes **"Anulado"** in Spanish (T:10).

### Formatting
- **GL-FMT-MONEY**
  - `Intl.NumberFormat`, style currency, currency `PEN` (overridable by env `SIDEC_CURRENCY`).
  - Locale `es-PE` (env `SIDEC_LOCALE`), which renders like `S/ 1,234.50`. In English, `en-US` renders `PEN 1,234.50` (B:57-60, 137-139).
  - The backend sends amounts as integer cents (`cents()` in SVC:12-13).
- **GL-FMT-NUM**
  - Counts use `Intl.NumberFormat('es-PE')` or `('en-US')` (B:61-62).
  - Exception: the agencies and products totals use `String()`, so they are not formatted (B:247,256).
- **GL-FMT-DATE**: there is no date localization. Dates are shown as raw ISO `YYYY-MM-DD` strings from the backend.

### Global shell (all authenticated views)
- **GL-SHELL-SIDEBAR** (left `<header class="workspace-header">`, 264px wide), in this order (for example V/dashboard:7-23):
  1. Brand: the "SD" mark, "SIDEC", and "Distribution and consignment / Distribución y consignación".
  2. "Overview / Resumen" (`nav.dashboard`).
  3. Language switch (one visible button).
  4. "Agencies / Agencias".
  5. "Collections / Cobranzas".
  6. "Products / Productos".
  7. "Guides / Guías".
  8. "Liquidations / Liquidaciones".
  9. "Inventory / Inventario".
  10. "Users / Usuarios": this item exists **only in the users, user-form and user-detail views** (V/users:16), which only admins can load.
  11. Account block: name and role.
  12. "Sign out / Cerrar sesión" (`session.logout`).
  - The current section's button carries the `nav-active` class.
- **GL-SHELL-IDENTITY**
  - `account-name` is `session.name`, falling back to "SIDEC staff / Personal de SIDEC".
  - `account-role` is "Administrator / Administrador" or "Operator / Operador" (B:440-443).
  - The block is hidden at 900px and below (CSS:480).
- **GL-SHELL-TOPBAR**
  - Sticky bar, 72px tall, with a context label and the view title.
  - Context is "SIDEC / Workspace / SIDEC / Área de trabajo". Exceptions: guide-form "SIDEC / Guides / SIDEC / Guías", movement-form "SIDEC / Inventory / SIDEC / Inventario", user views "SIDEC / Administration / SIDEC / Administración".
- **GL-LOGOUT**: calls `sessionStore.logout` (delegate `revoke`), deletes the local session, clears the cookie, and navigates to login (B:470-478).
- **GL-NAV-RBAC**
  - `nav.users` is allowed only for admin (C:70). The binding also returns null for non-admins, which ends in "Action unavailable." (B:469).
  - All other navigation is allowed for both ADMIN and OPERADOR.
- **GL-ERR-ENVELOPE**
  - Errors are `{ok:false, code, message, recovery}` with codes `VALIDATION`, `UNAUTHENTICATED` ("Session expired. / La sesión ha caducado."), `FORBIDDEN`, `STATE_CONFLICT` (recovery `refresh`), `IDEMPOTENCY_MISMATCH` and `INTERNAL` (B:447-449).
  - Errors render in the `Status id="result"` zone next to the actions.
- **GL-STALE**
  - Every write sends `stateVersion`. The backend compares it with `row_version`, which a trigger bumps on every UPDATE of `agencias`, `cobranzas`, `usuarios` and `movimientos_inventario` (migrations `c49a80e6f3d2`, `e41a7d2c905b`) and on `producto` (migration `d31f6a2b9c80`).
  - A mismatch returns `STATE_CONFLICT` with the message "This X changed. Reload and try again." (T:105-110).
- **GL-IDEMPOTENCY**
  - Writes are claimed per `(user, view, eventId)` for 24 hours, keyed by a request hash (REPO:544-562).
  - Replaying the same request returns the stored result. A different payload under the same eventId returns `EVENT_MISMATCH`.
  - The backend checks that each event is posted from its expected view (SVC:347-363). `user.*` and `inventory.movement-*` require ADMIN (SVC:362).
- **GL-SCOPE (operator)**
  - OPERADOR sees an agency only if a row exists in `aegis_agency_access(user_id, agency_id)`.
  - This applies to agencies, guides, liquidations, collections, the dashboard, guide-form agency choices, and catalog-detail for guides and liquidations (REPO:27,61,204,231,287,368,381,408,490,520).
  - **Products and inventory are not scoped**: both roles see everything (REPO:298-315, 386-399, 431-440).
  - When an operator creates an agency, access to it is granted automatically (REPO:249-254). A migration seeded access to every agency for existing operators (`e41a7d2c905b`).
- **GL-PAGINATION**
  - Server-side, page size 20 (B:8). The backend allows 1-30 (RT:81).
  - "Previous page / Página anterior" clamps at page 1.
  - "Next page / Página siguiente" past the end restores the page and shows "No more agencies/products/collections/records/entries/users. / No hay más …" (for example B:563-566).
  - The screen shows "<Entity> N" (total count) and "Page / Página N". There is no page count.
- **GL-PDF**: **there is no PDF or print feature anywhere in the Luxel frontend or the aegis API.** The backend has `pdf_service`, but only the legacy Next API uses it. Reports are also absent.

---

## 1. Login: `/dom/login`, view `login`
- **LG-LAYOUT**: two panels (V/login:4-40).
  - Story panel: brand "SD", "SIDEC", "Distribution and consignment".
    - Heading h2 "Every delivery accounted for. / Cada entrega, bajo control."
    - Paragraph: "Keep publications moving… / Lleva las publicaciones del almacén a cada agencia y completa el ciclo con devoluciones y cobranzas."
    - Three flow steps: "Dispatch · Guides and stock / Despacho · Guías y stock", "Settlement · Sales and returns / Liquidación · Ventas y devoluciones", "Collection · Payments and balances / Cobranza · Pagos y saldos".
    - Footer "One clear record for every agency. / Un registro claro para cada agencia."
  - Form panel: h1 "Welcome back / Bienvenido de nuevo", intro "Sign in to your SIDEC workspace. / Inicia sesión en tu espacio de SIDEC."
- **LG-FIELDS**
  - `username`: "Username / Usuario", text, required, maxLength 50, `autocomplete=username`.
  - `password`: "Password / Contraseña", password, required, maxLength 128, `autocomplete=current-password` (V/login:30-31).
- **LG-SUBMIT**
  - Button "Sign in / Iniciar sesión" (`session.login`). Busy label "Signing in… / Iniciando sesión…".
  - On success: the session rotates, the cookie is set, and the user is sent to the dashboard with the entry shutter (B:481-506).
- **LG-ERRORS**
  - A missing or non-string field gives "Enter a username and password. / Introduce usuario y contraseña."
  - Any backend failure gives "Sign in failed. Check your credentials. / No se pudo iniciar sesión. Revisa tus credenciales." This covers wrong credentials **and** an inactive user (B:485-504).
  - Errors render as `.login-status-error`.
- **LG-LANG**: language switch under the form, plus the note "For authorized SIDEC staff only. / Solo para personal autorizado de SIDEC."

## 2. Dashboard: `/dom/dashboard`, view `dashboard` (both roles)
- **DB-HEAD**: h1 "Distribution desk / Centro de distribución"; intro "Your dispatches, settlements, and collections in one place. / Tus despachos, liquidaciones y cobranzas en un solo lugar." (V/dashboard:26-29)
- **DB-KPI-OUTSTANDING**: "Balance to collect / Saldo por cobrar", money. It is the sum of `monto_pendiente` over **PENDIENTE** collections in visible agencies (REPO:206-211; B:200).
- **DB-KPI-PENDING**: "Collections awaiting payment / Cobranzas pendientes de pago". Count of PENDIENTE collections.
- **DB-KPI-NETWORK**: "Across your network / En toda tu red", three rows:
  - "Agencies": visible, non-deleted agencies.
  - "Guides": all guides of visible agencies, any status.
  - "Collections": all collections of visible agencies (REPO:199-222).
- **DB-CTA**: "Review collections / Revisar cobranzas" goes to collections.
- **DB-FLOW**: "Follow the work / Sigue las operaciones" with "From delivery to payment / De la entrega al pago". Three numbered cards:
  - 01 Guides: "Check deliveries and their status." Link "Browse guides / Ver guías".
  - 02 Liquidations: "Review sales and returns." Link "Browse liquidations / Ver liquidaciones".
  - 03 Collections: "Record payments against balances." Link "Manage collections / Gestionar cobranzas".
- **DB-RECORDS**: "Keep records current / Mantén los registros al día", with cards:
  - Agencies "Contacts and assignments", link "Manage agencies".
  - Products "Catalog and pricing", link "Manage products".
  - Inventory "Available stock", link "Check inventory".
  - **Admin only**: "Manage users / Gestionar usuarios", from `dashboard.adminLinks` (SVC:132-133). This link is how an admin reaches Users from the non-admin views.
- **DB-SHUTTER**
  - After login, `entryUntil = now + 3s` (B:497).
  - When the dashboard loads inside that window, the `entry-indicator` zone gets status success with text "Entering workspace / Entrando al área de trabajo" (B:513-515).
  - The CSS `.workspace:has(.entry-active) .entry-shutter::before` draws a full-screen striped green panel. Stripes are `repeating-linear-gradient(180deg,#214a35 0 31px,#193e2d 32px 35px)`, with a bottom border `.55rem solid #91b894` and shadow `0 1rem 2rem rgba(19,47,32,.22)`.
  - It rises by `translateY(-105%)` over `.85s` with `cubic-bezier(.2,.72,.18,1)`.
  - It only runs under `prefers-reduced-motion: no-preference`. The signal text is visually hidden (CSS:460-472).
  - Any navigation resets `entryUntil` (B:470).

## 3. Agencies list: `/dom/agencies` (both roles; operators see only their scope)
- **AG-LIST-HEAD**: h1 "Agencies / Agencias"; intro "Manage agency contacts and assignments. / Gestiona los contactos y las asignaciones de agencias."; button "New agency / Nueva agencia" (`agency.new` clears the selection and opens agency-form).
- **AG-LIST-SEARCH**
  - Field `query` "Search agencies / Buscar agencias", maxLength 80.
  - Matched server-side with ILIKE against name, code, owner and agent (REPO:290-291).
  - Server validation: query ≤ 80 characters and a known status, otherwise "Invalid search. / Búsqueda no válida." (B:551-553).
- **AG-LIST-FILTER**
  - Select `status` "Status / Estado".
  - Options: All statuses / Todos los estados; Active / Activo; Inactive / Inactivo.
  - Button "Apply filters / Aplicar filtros". Applying resets to page 1.
- **AG-LIST-SORT**: fixed order, ACTIVO first, then name, then id (REPO:292). There is no user sort.
- **AG-LIST-COLS**
  - Code / Código (monospace), Agency / Agencia (bold), Owner / Propietario, Agent / Agente, Phone / Teléfono, Status / Estado (dot pill), Details / Detalles with "Open / Abrir".
  - Empty owner, agent or phone shows "—" (SVC:288-291).
- **AG-LIST-META**: "Agencies N", "Page N". Pagination as in GL-PAGINATION.
- **AG-LIST-OPEN**: `agency.select` calls `POST events/agency.select`, which checks scope. Out of scope gives FORBIDDEN "Action unavailable." (B:533-544; SVC:560-572).
- **AG-LIST-EMPTY**: the table renders an empty tbody. There is no dedicated empty-state message.

## 4. Agency detail: `/dom/agency-detail`
- **AG-DET-FIELDS**
  - h1 is the name. Kicker "Agency / Agencia" plus code.
  - Facts: Status / Estado (localized), Owner / Propietario, Agent / Agente, Phone / Teléfono, Address / Dirección (wide).
  - Address shows an empty string when null; the other facts show "—" (SVC:321-328).
- **AG-DET-ACTIONS**
  - "Edit agency / Editar agencia" goes to agency-form.
  - "Change status / Cambiar estado" (secondary) and "Delete agency / Eliminar agencia" (danger) first re-read the detail. If the version differs: STATE_CONFLICT "This agency changed. Reload and try again." Otherwise `pendingAgencyAction` is set to `delete`, or to `deactivate`/`reactivate` depending on the current status, and the user goes to agency-confirm (B:670-683).
- **AG-DET-COLLECTIONS**
  - h2 "Collections / Cobranzas". List of the agency's last 30 collections.
  - Label format: `#<id> · <ESTADO raw> · <cents> cents pending`. In Spanish, "céntimos pendientes" replaces "cents pending". The status is **not** localized and the amount is raw cents (SVC:326-327; T:190-192).
  - Clicking calls `collection.select`, checks scope, and opens collection-detail.
- **AG-DET-RBAC**: all actions are allowed for both roles (C:224-232). Operators are limited by scope.
- **AG-DET-NOSEL**: with no selected agency, `readView` throws "No agency selected" (B:375).

## 5. Agency form: `/dom/agency-form` (create and edit)
- **AG-FORM-PREFILL**
  - New: title "New agency / Nueva agencia", summary "Enter the agency details. / Introduce los datos de la agencia.", all fields empty.
  - Edit: title "Edit agency / Editar agencia", summary "Update the agency details below. / Actualiza los datos de la agencia.", current values loaded (SVC:303-316).
- **AG-FORM-FIELDS** under heading "Agency details / Detalle de agencia" (V/agency-form:28-32):
  - `name` "Agency name / Nombre de la agencia", required, max 150, wide.
  - `owner` "Owner / Propietario", max 150.
  - `agent` "Agent / Agente", max 150.
  - `phone` "Phone / Teléfono", max 20.
  - `address` "Address / Dirección", max 250.
- **AG-FORM-VALID** (backend, SVC:591-619):
  - Missing keys: "Complete the agency form."
  - Over a length limit: "An agency field is too long."
  - Blank name: "Agency name is required. / El nombre de la agencia es obligatorio."
  - Blank optional fields are stored as NULL.
  - Create with a version other than "0": "Reload the agency form."
  - Edit with a stale version: STATE_CONFLICT.
  - Any network failure: "Agency could not be saved."
- **AG-FORM-CREATE**: code is auto-assigned as `A%03d` (max + 1, under an advisory lock). Status starts ACTIVO. An operator gets access automatically (REPO:236-255).
- **AG-FORM-SUBMIT**: "Save changes / Guardar cambios", busy label "Saving… / Guardando…". On success the user goes to agency-detail; there is no success toast.
- **AG-FORM-CANCEL**: "Cancel / Cancelar" returns to agency-detail when editing, or to agencies when creating (B:706-708).

## 6. Agency confirm: `/dom/agency-confirm`
- **AG-CONF-VIEW**
  - h1 is the action: "Delete agency", "Deactivate agency" or "Reactivate agency" (B:306-311).
  - **Gap:** this h1 text is generated as literal English after localization, so it likely stays English in Spanish. T does contain the translations (T:27-29).
  - Intro "Review this change before continuing. / Revisa este cambio antes de continuar."
  - Facts: Agency / Agencia (name), Current status / Estado actual.
- **AG-CONF-CONFIRM**
  - "Confirm change / Confirmar cambio" (danger button) posts `events/agency.confirm` with `inputs.action`.
  - The backend checks the version, then the expected status ("Agency status changed."). Delete is refused when the agency has guides in EN_VENTA, PENDIENTE_LIQUIDACION or PARCIALMENTE_LIQUIDADA: "Agency has active guides. / La agencia tiene guías activas."
  - Delete is a soft delete (`eliminado=true`). Deactivate and reactivate toggle between INACTIVO and ACTIVO (SVC:621-639; REPO:264-277).
  - After a delete the user goes to agencies; otherwise back to agency-detail.
- **AG-CONF-CANCEL**: "Cancel" clears the pending action and returns to agency-detail.

## 7. Products list: `/dom/products` (both roles, no scope)
- **PR-LIST-HEAD**: h1 "Products / Productos"; intro "Manage the catalog and pricing. / Gestiona el catálogo y los precios."; button "New product / Nuevo producto".
- **PR-LIST-SEARCH**: "Search products / Buscar productos", max 80. ILIKE against code, name and category (REPO:304-305).
- **PR-LIST-FILTER**: status All / Active / Inactive; "Apply filters". Sorted by name, then id.
- **PR-LIST-COLS**: Code / Código, Product / Producto, Category / Categoría ("—" when null), Price / Precio (money), Status / Estado, Details / Detalles with "Open".
- **PR-LIST-OPEN**: `product.select` goes to product-detail. The backend checks only that the product exists and is not deleted.

## 8. Product detail: `/dom/product-detail`
- **PR-DET-FIELDS**: h1 is the name. Kicker "Product / Producto" plus code. Facts: Category, Price (money), Status.
- **PR-DET-ACTIONS**: "Edit product / Editar producto", "Change status", "Delete product / Eliminar producto". Same version-check-then-confirm flow as agencies (B:760-773).

## 9. Product form: `/dom/product-form`
- **PR-FORM-PREFILL**
  - New: title "New product / Nuevo producto", summary "Enter the product details. / Introduce los datos del producto."
  - Edit: title "Edit product / Editar producto", summary "Update the product details below. / Actualiza los datos del producto.", price as a decimal string.
- **PR-FORM-FIELDS** under heading "Product details / Detalle de producto":
  - `name` "Product name / Nombre del producto", required, max 100.
  - `category` "Category / Categoría", max 50.
  - `price` "Price / Precio", decimal, required.
- **PR-FORM-VALID** (SVC:663-694):
  - "Complete the product form."
  - "Check the product name and category."
  - "Enter a valid price."
  - "Enter a valid price with two decimal places.": price must be between 0 and 99999999.99 with at most 2 decimals.
  - Version errors: "Reload the product form." for a create with the wrong version, or STATE_CONFLICT on edit.
  - Fallback: "Product could not be saved."
- **PR-FORM-CREATE**: code `P%03d`, status ACTIVO.
- **PR-FORM-SUBMIT**: "Save product / Guardar producto" (busy "Saving…") goes to product-detail. "Cancel" returns to detail or list.

## 10. Product confirm: `/dom/product-confirm`
- **PR-CONF**
  - Same layout as agency-confirm. h1 "Delete product", "Deactivate product" or "Reactivate product". The same English-h1 gap applies (B:324-329).
  - Delete is refused when the product appears in a guide that is EN_VENTA, PENDIENTE_LIQUIDACION or PARCIALMENTE_LIQUIDADA: "Product has active guides. / El producto tiene guías activas." Delete is a soft delete (REPO:335-348).
  - After a delete the user goes to products; otherwise to product-detail.
  - "Confirm change" (danger) and "Cancel".

## 11. Collections list: `/dom/collections` (scoped)
- **CO-LIST-HEAD**: h1 "Collections / Cobranzas"; intro "Track balances and record payments. / Controla los saldos y registra los pagos."
- **CO-LIST-SEARCH**: "Agency or guide / Agencia o guía", max 80. ILIKE against agency code, agency name and guide number (REPO:523-524).
- **CO-LIST-FILTER**: status All statuses / Pending / Collected / Cancelled, shown in Spanish as Todos los estados / Pendiente / Cobrado / Anulado.
- **CO-LIST-SORT**: "Sort by / Ordenar por" with four options (REPO:9-14):
  - "Newest first / Más recientes primero" (`id DESC`).
  - "Oldest first / Más antiguos primero".
  - "Highest outstanding / Mayor saldo pendiente".
  - "Lowest outstanding / Menor saldo pendiente".
  - Button "Apply filters". Invalid input gives "Invalid collection filters."
- **CO-LIST-KPI**: "Outstanding in results / Pendiente en resultados" is the sum of `monto_pendiente` over **PENDIENTE** rows in the filtered set, shown as money.
- **CO-LIST-COLS**: Guide / Guía (guide number), Agency / Agencia, Status / Estado (localized), Amount / Importe, Paid / Pagado, Outstanding / Pendiente (all money), Details with "Open".
- **CO-LIST-OPEN**: `collection.open` checks scope and opens collection-detail.

## 12. Collection detail: `/dom/collection-detail` (confidential)
- **CO-DET-FIELDS**: h1 is the agency name. Intro "Collection balance and payment status / Saldo y estado de pago de la cobranza". Facts: "Collection total / Total de cobranza", Paid / Pagado, Outstanding / Pendiente (money), Status.
- **CO-DET-PAY**: "Record payment / Registrar pago" goes to collection-payment.
- **CO-DET-MARK**
  - "Mark as collected / Marcar como cobrada" (secondary, busy "Recording… / Registrando…"). There is **no confirmation view**.
  - Only a PENDIENTE collection can be marked; otherwise "Action unavailable."
  - It sets `paid = monto`, `pending = 0`, status COBRADO, and updates the paid, pending and status zones in place.
  - Success message: "Collection marked as paid. / Cobranza marcada como pagada." (B:840-863; SVC:574-589).
  - **Quirk:** the patched zones are built without a session, so the money uses es-PE formatting and the status stays raw ("COBRADO") even in English.

## 13. Collection payment: `/dom/collection-payment` (confidential)
- **CO-PAY-SUMMARY**: h1 "Record payment / Registrar pago". Intro is the agency name. Facts: Collection total, "Currently paid / Pagado hasta ahora", Status.
- **CO-PAY-FIELD**: under "Payment amount / Importe del pago", field `paid` "Total paid after this payment / Total pagado después de este pago", decimal, required. The value is the **cumulative** total paid, not the increment.
- **CO-PAY-VALID** (SVC:641-661):
  - "Enter the total paid amount."
  - "Enter a valid amount."
  - "Use at most two decimal places."
  - "The total paid amount must be between zero and the collection total.": also returned when the collection is ANULADA.
  - "Enter a higher paid amount.": when the value equals the current paid amount. A lower value is accepted.
  - STATE_CONFLICT: "This collection changed. Reload and try again."
  - Status becomes COBRADO when paid equals the amount, otherwise PENDIENTE (REPO:571-580).
- **CO-PAY-SUBMIT**: "Save payment / Guardar pago" (busy "Saving…") returns to collection-detail with no message. "Cancel" returns to detail.

## 14. Guides list: `/dom/guides` (scoped)
- **GU-LIST-HEAD**: h1 "Guides / Guías"; intro "Review deliveries and guide status. / Revisa las entregas y el estado de las guías."; button "+ New guide / + Nueva guía" (`guide.new` resets the draft and opens guide-form).
- **GU-LIST-SEARCH**: "Search by code or name / Buscar por código o nombre", max 80. ILIKE against guide number and agency name.
- **GU-LIST-FILTER**: status with six options: All statuses, In sale, Pending liquidation, Partially liquidated, Liquidated, Cancelled. Button "Search / Buscar". An invalid value gives "Invalid guide status."
- **GU-LIST-SORT**: fixed, `fecha DESC, id DESC`.
- **GU-LIST-COLS**: Guide / Guía (number), Agency / Agencia, Date / Fecha (ISO), Status / Estado (title-cased, then localized), Details with "Open".
- **GU-LIST-OPEN**: `guides.open` reads catalog-detail first. On failure: FORBIDDEN "Record unavailable. / Registro no disponible." (B:909-926).

## 15. Liquidations list: `/dom/liquidations` (scoped)
- **LQ-LIST**
  - h1 "Liquidations / Liquidaciones"; intro "Review settlements and returns. / Revisa las liquidaciones y devoluciones."
  - Search "Search by code or name" against guide number and agency name. There is no status filter. Button "Search".
  - Columns: Guide, Agency, Date (liquidation date), Status (LIQUIDADO shows Liquidated / Liquidado; ANULADA shows Cancelled / Anulada), Details with "Open".
  - Sorted by `l.fecha DESC`.
  - **There is no create, edit or annul for liquidations in Luxel.**

## 16. Inventory list: `/dom/inventory` (both roles, no scope)
- **IN-LIST**
  - h1 "Inventory / Inventario"; intro "Check available stock by product. / Consulta el stock disponible por producto."
  - Search by code or name.
  - Columns: Code, Product, Category, Status, "In stock / En stock", Details.
  - Stock is `Σ(STOCK_INICIAL + INGRESO + DEVOLUCION) − others`, as a normalized decimal string that can be negative (REPO:386-398; SVC:215).

## 17. Guide form: `/dom/guide-form` (both roles; agencies scoped)
- **GF-HEAD**: h1 "Create a guide / Crear una guía"; intro "Record a delivery with product lines and agency collection values. / Registra una entrega con sus productos y los importes de cobranza de la agencia."; "Back to guides / Volver a guías" (`guide.cancel` discards the draft and goes to guides).
- **GF-DETAILS**, under "Delivery details / Detalles de la entrega":
  - `number` "Guide number / Número de guía", required, max 10.
    - Prefill: next `G%06d` after the highest existing `^G[0-9]{1,9}$`. "G000001" when none exist; empty when above 999999999 (SVC:34-36; REPO:50-53).
  - `date` "Delivery date / Fecha de entrega", type date, required. Prefill is the server's today.
  - `agency` select "Agency / Agencia", required.
    - First option "Choose an agency / Elige una agencia" (key `0`).
    - Choices are active, non-deleted, scoped agencies ordered by name, at most 512. Above that: "Too many agencies for this form." (REPO:24-30; SVC:32-33).
  - Button "Update agency rates / Actualizar tasas de la agencia" (`guide.agency`).
  - `defaultrate` select "Suggested collection rate / Tasa de cobranza sugerida".
    - Base options 0%, 20%, 50%, 100%, followed by up to 12 distinct `porcentaje_cobro` values used before in that agency's guide lines, deduplicated by value in cents.
    - Keys are `r<cents>` (for example `r2000`); labels are `<value>%`. Default `r2000`, which is 20% (SVC:37-40, 52-53; REPO:44-49; B:420-421).
  - Hint: "Choose an agency, then update its rates. Each product line can use its own rate."
- **GF-PRODUCT-SEARCH**
  - Under "Delivered products / Productos entregados", with "Up to 30 lines / Hasta 30 líneas".
  - Field `productquery` "Find products by name or code / Buscar productos por nombre o código", max 80.
  - Buttons "Find products / Buscar productos" and "Show all products / Mostrar todos los productos" (the second clears the query).
  - Backend search: active, non-deleted products. Name matching is accent-insensitive (`translate` on áéíóúüñ) with LIKE `%q%`, or code ILIKE.
  - Ordering: products previously delivered to the selected agency first, then name. LIMIT 121; the frontend shows 120, keeping the products already chosen in lines visible (REPO:31-43; B:422-428).
  - Products are **not** limited by agency.
- **GF-CATALOG-NOTE** (SVC:54-64; Spanish via B:164-177):
  - "No products match this search…": Spanish "No hay productos que coincidan. Usa Mostrar todos los productos para borrar el filtro."
  - "No active products are available."
  - "Showing the first 120 active products…"
  - "N matching product(s)." / "N producto(s) encontrado(s)."
  - "N active products available." / "N productos activos disponibles."
- **GF-LINES**: a collection of line cards, at most 30 (V/guide-form:34-44). Each card has:
  - `product` select "Product / Producto", required. Placeholder "Choose a product / Elige un producto" (key `0`).
  - `qty` "Quantity / Cantidad", integer, 1–999999, maxLength 6, required. Default "1".
  - `price` "Public price (PEN) / Precio al público (PEN)", decimal, maxLength 11, required. **Filled automatically from the product price when the product changes** (B:1190-1193).
  - `rate` "Agency rate (%) / Tasa de agencia (%)", decimal, maxLength 6, required. Default "20". A new line takes the current default rate divided by 100 (B:1244-1248).
  - Read-only "Public subtotal (PEN) / Subtotal al público (PEN)" = `qty×price`, 2 decimals.
  - Read-only "Agency total (PEN) / Total de agencia (PEN)" = `qty×price×rate/100`, 2 decimals.
  - Either result shows "—" when price or rate is empty (B:141-150). These are plain decimals, not currency-formatted.
  - "Remove line / Quitar línea" (`guide.remove-line`).
  - Any change fires `guide.line-change`. The CSS classes `luxel-calc-*` mark the computed cells for live calculation in the browser.
- **GF-ADD**: "+ Add product / + Añadir producto" (`guide.add-line`). At 30 lines: "A guide can have up to 30 product lines."
- **GF-NOTES**: `notes` "Notes (optional) / Notas (opcional)", max 500.
- **GF-TOTAL**: "Agency collection total (PEN) / Total a cobrar a la agencia (PEN)" = sum of the line agency totals, 2 decimals. Initial "0.00" (B:157-162).
- **GF-CLIENT-VALID** (binding):
  - Malformed rows: "Check the product lines." Each row must be a 5-tuple `[id, product, qty, price, rate]` with unique ids, at most 30 rows.
  - Unknown product: "Choose a product from the available lines."
  - qty must match `^\d{1,6}$` and be ≥1; price `^\d{1,8}(\.\d{1,2})?$`; rate `^\d{1,3}(\.\d{1,2})?$` and ≤100. Empty values are allowed while editing. Otherwise: "Check the quantity, price, and percentage in every line."
  - Header fields: "Check the guide fields." / "Choose valid guide fields and an available agency." Number ≤10, notes ≤500, query ≤80, date a real ISO date, agency in the allowed set, rate in the allowed set (B:1184-1218).
  - Draft version mismatch: STATE_CONFLICT "The guide draft changed. Reload the form." (B:1172-1173).
  - Refresh failure: INTERNAL "Guide choices could not be refreshed."
  - If the chosen agency becomes unavailable (404), the agency resets to `0` (B:409-414).
- **GF-SAVE**
  - "Create guide / Crear guía", busy "Creating… / Creando…". Sends number, date, agency, notes and lines (B:1256-1271).
  - Backend validation (SVC:402-454): "Check the guide fields."; "Enter a valid guide number and notes."; "Choose a valid date and agency."; "Agency unavailable."; "Add between 1 and 30 products."; "Check every product line."; "Duplicate product line."; "Enter a product, quantity, price, and percentage for every line."; "Check the quantity, price, and percentage in every line." (qty an integer 1–999999, price 0–99999999.99 with 2 decimals, rate 0–100 with 2 decimals); "A product is unavailable."; "Guide number already exists."
  - Fallback: "Guide could not be created."
  - Errors use `.guide-error` styling.
  - **Duplicate products across lines are allowed**; only line keys must be unique.
- **GF-SAVE-EFFECT**: inserts `guia` with status EN_VENTA, one `detalle_guia` per line, and one `SALIDA_GUIA` inventory movement per line whose observation is the agency name (REPO:73-99). The user then goes to catalog-detail for the new guide.
- **GF-NO-EDIT**: there is no guide edit or annul in Luxel.

## 18. Catalog detail: `/dom/catalog-detail` (guide, liquidation or inventory record)
- **CD-COMMON** (V/catalog-detail; SVC:231-283):
  - "Back to list / Volver a la lista" (`record.back`) returns to the originating list.
  - h1 `record.title` (the agency name for guides and liquidations, the product name for inventory).
  - Kicker: kind (Guide/Guía, Liquidation/Liquidación, Inventory/Inventario) plus code.
  - Facts:
    - Date label: "Date/Fecha", or for inventory "Latest movement/Último movimiento".
    - "Status" (title-cased and localized).
    - Notes label: "Notes/Notas", or for inventory "Category/Categoría", wide. Shows "—" when empty.
    - "Financial summary / Resumen financiero", wide.
  - Section "Record lines / Líneas del registro" with count and page, paged at 20 (`record.next` / `record.previous`, "No more entries.").
  - Each entry shows its label in bold and a detail line.
- **CD-GUIDE**
  - Code is the guide number, date is the guide date, notes are the observation, financial is empty.
  - No related links.
  - Lines: product name; detail `"<qty> delivered · S/ <price> · <rate>% collection · S/ <qty×price> value"`. Spanish: "entregados … cobranza … valor" (T:159-160).
  - Scoped.
- **CD-LIQ**
  - Code is the guide number, date is the liquidation date, notes are the observation.
  - Financial: `"Amount S/ x · Paid S/ y · Outstanding S/ z"`; Spanish "Importe … Pagado … Pendiente" (T:166-170).
  - Related buttons: "Open guide / Abrir guía" (`guides-<id>`, opens catalog-detail for that guide) and "Open collection / Abrir cobranza" (`collections-<id>`, opens collection-detail).
  - Lines: product name, or "Product removed"; detail `"<sold> sold · <returned> returned · S/ <price> price · <rate>% collection · S/ <total> total"`, Spanish "vendidos/devueltos/precio/cobranza/total".
  - Scoped.
  - Failure: "Related record unavailable." with the previous selection restored (B:965-987).
- **CD-INV**
  - Code, latest movement date, status, category.
  - Lines: movement type title-cased (for example "Salida Guia", "Stock Inicial"); detail `"<date> · <qty> units[ · notes]"` ("unidades" in Spanish). Sorted by date descending.
  - **Admin only**:
    - Button "Register manual movement / Registrar movimiento manual" (`inventory.movement-new`).
    - List "Editable inventory movements": every movement **not** linked to a guide or liquidation detail, labelled `"<TYPE> · <date> · <qty>"`, each with "Edit / Editar" (`inventory.movement-edit`) (SVC:273-279).
  - Operators see neither. The contract `allow(['admin'])` (C:181-182) and the binding (B:988-999) both enforce this.

## 19. Movement form: `/dom/movement-form` (ADMIN only)
- **MV-FORM**
  - h1 "Register movement / Registrar movimiento" or "Edit movement / Editar movimiento". Kicker "Product ID / ID del producto" with the numeric id.
  - Fields under "Movement details / Detalles del movimiento":
    - `type` select "Movement type / Tipo de movimiento", required. Options INGRESO "Stock received / Stock recibido" (default) and STOCK_INICIAL "Opening stock / Stock inicial".
    - `quantity` "Quantity / Cantidad", decimal, required.
    - `date` "Date / Fecha", date, required, default today.
    - `notes` "Notes / Notas", max 500.
  - Validation (SVC:456-489): "Check the movement details."; "Enter a valid quantity and date."; "Invalid product or quantity." (quantity >0, ≤99999999.99, 2 decimals); "Reload the form."; "Movement is not editable." (linked movements); STATE_CONFLICT "This movement changed…".
  - "Save movement / Guardar movimiento" (busy "Saving…") and "Cancel" both return to catalog-detail.
  - A non-admin gets FORBIDDEN "Administrator access required. / Se requiere acceso de administrador."

## 20. Users list: `/dom/users` (ADMIN only)
- **US-LIST**
  - h1 "Users / Usuarios"; intro "Manage access and operator assignments. / Gestiona accesos y asignaciones de operadores."; "New user / Nuevo usuario".
  - Search "Search users / Buscar usuarios", max 80, ILIKE against name and username. Button "Search". Sorted by name.
  - Columns: Name / Nombre, Username / Usuario, Role / Rol (Administrador / Operador), Status / Estado (Active / Activo, Inactive / Inactivo), Details with "Open" (`user.select`).

## 21. User form: `/dom/user-form` (ADMIN only)
- **US-FORM**
  - h1 "New user / Nuevo usuario" or "Edit user / Editar usuario".
  - Note: "The username cannot be changed after creation. Leave the password blank to keep the current one."
  - Fields under heading "Account / Cuenta":
    - `name` "Name / Nombre", required, max 150.
    - `username` "Username / Usuario", required, max 50. It stays editable in the UI, but the backend rejects a change.
    - `password` "Password / Contraseña", max 256.
    - `role` select "Role / Rol": Administrator / Operator. Default `operador` for a new user.
  - Validation (SVC:491-524): "Check the user details."; "Enter a password for the new user."; "Username already exists."; "Invalid user."; "User unavailable."; STATE_CONFLICT; "Username cannot be changed."; "You cannot remove your own administrator role."
  - "Save user / Guardar usuario" goes to user-detail. "Cancel" returns to detail or list.

## 22. User detail: `/dom/user-detail` (ADMIN only)
- **US-DET**
  - "Back to users / Volver a usuarios". h1 is the name. Facts: Username, Role, Status.
  - Actions:
    - "Edit user" goes to user-form.
    - "Change active status / Cambiar estado activo" toggles immediately with no confirmation. "You cannot deactivate your own account." Success "User status updated. / Estado del usuario actualizado."
- **US-DET-ACCESS** (operator agency scope)
  - "Operator agency access / Acceso del operador a agencias", with the note "Access changes apply immediately to the selected operator."
  - Table of all non-deleted agencies by name, paged at 20. Columns: Code, Agency, "Access / Acceso" (Assigned / Asignada, Not assigned / No asignada), "Change / Cambiar" with a button "Remove access / Quitar acceso" or "Grant access / Conceder acceso" (`user.agency`).
  - The toggle inserts or deletes in `aegis_agency_access` and bumps the user's `row_version`. Success "Agency access updated. / Acceso a la agencia actualizado." (SVC:539-558; REPO:155-169).
  - For ADMIN users the list is empty (SVC:114). Changing access for a non-operator returns "Operator unavailable."

---

## 23. Visual system (CSS)

### Color tokens (CSS:2-15)
| Token | Value |
|---|---|
| `--sidec-green` | `#1f7a3d` |
| `--sidec-green-dark` | `#14532a` |
| `--sidec-green-light` | `#e3f5e9` |
| `--sidec-ink` | `#16213b` |
| `--sidec-muted` | `#5b6b8c` |
| `--sidec-line` | `#dfe6f4` |
| `--sidec-bg` | `#f3f6fc` |
| `--sidec-surface` | `#fff` |
| `--sidec-sidebar-width` | `264px` |

- Root font is `18px/1.5 Arial, sans-serif`, color ink, background `--sidec-bg`, `color-scheme: light`.
- Login headings use `"Avenir Next","Segoe UI",Arial`. Codes use `ui-monospace, SFMono-Regular, Menlo, monospace`.

### Layout
- `.workspace` is a grid: columns `264px | minmax(0,1fr)`, rows `72px | 1fr`.
- `.workspace-header` is the sticky full-height sidebar: padding `20px 14px`, white, right border `--sidec-line`.
- `.workspace-topbar` is sticky, `padding-inline: 32px`, with a bottom border. Its span is uppercase `.76rem` muted, its strong is `1.05rem`.
- `.workspace-main` is `min(100%,1180px)` wide with padding `28px 32px 60px`. `.guide-main` is 1240px.
- `.workspace-title` is `clamp(1.65rem,2.5vw,1.9rem)` with letter-spacing `-.02em`. `.workspace-intro` is at most 60ch, muted.
- At ≤900px the sidebar becomes a horizontal, scrollable top nav, the topbar is 56px, and the account block is hidden (CSS:473-485).

### Sidebar
- `.workspace-mark` is a 40px square, radius 12, gradient `135deg #34a35f → green-dark`, white text.
- `.nav-action`: min height 47px, radius 10px, `.94rem`, weight 700. Hover background is `--sidec-bg`.
- `.nav-active` and `.nav-logout` use a green-light background with green-dark text.
- `.workspace-account` sits at the bottom with a top border.
- `.language-switch button`: 44px high, radius 9, line-colored border, green-dark text.

### Cards and panels
- `.workspace-panel`, `.detail-panel` and `.agency-filters` all have radius 16px, a `--sidec-line` border and white background.
- Dashboard pieces:
  - `.dashboard-board` is a two-column grid (1.45fr / .85fr).
  - `.dashboard-balance` has a green-light background; `.dashboard-balance-value` is `clamp(2.7rem,5vw,4.8rem)`, weight 800.
  - `.dashboard-snapshot-row` has tabular numbers.
  - `.dashboard-flow` has three columns with a 16px gap.
  - `.dashboard-step` and `.dashboard-record` are bordered cards with radius 16.
  - `.dashboard-link` is green text.
  - A container query below 46rem collapses these to one column.
- Detail pages:
  - `.detail-facts` is a two-column grid; `.detail-fact` has a bottom border, a `.86rem` muted label and a `1.07rem` strong value; `.detail-fact-wide` spans both columns.
  - `.detail-kicker` is muted.
  - `.record-entries` and `.record-entry` are bordered rows with radius 10 (border `#dfe6f4`).

### Tables
- `.agency-table` has separate borders, radius 16, white background. Header cells are uppercase `.8rem` in `--sidec-muted` on `#fafcf8`, with letter-spacing `.04em`. Row hover is `#fafcf8`.
- `.agency-code` is monospace muted. `.agency-name` is bold ink.
- `.agency-status` is a pill-style dot: `::before` draws a `.48rem` circle in `currentColor`, with text `#176442` at `.83rem`, weight 700. **No status-specific colors**: all statuses share the same green.
- `.product-price` uses tabular numbers.
- `.agency-open` is a transparent button with green text; hover is green-light.
- Responsive card rows below 57rem: the table head is visually hidden and each cell gets a `::before` label. These labels are **hard-coded in English** in the CSS ("Owner", "Agent", "Phone", "Status", "Category", "Price", "Amount", "Paid", "Outstanding", "Username", "Role", "Date", "In stock") (CSS:232-266).

### Buttons
- `.button`: green background and border, radius 10, minimum height 3rem, weight 700. Hover is green-dark.
- `.button-secondary`: green-light background and border, green-dark text.
- `.button-danger`: border `#9e3e34`, background `#a83f35`, hover `#8c3028`.
- Focus ring: `3px solid --sidec-green`, offset 3px.

### Forms
- Filter bar `.agency-filters` is a grid `2fr | .8fr | auto`. Variants: `.collections-filters` (four columns), `.catalog-filters` (`1fr auto`), `.guide-filters`.
- Labels are `.87rem` bold muted. Inputs are 3rem high, line-colored border, radius 10.
- `.agency-form` is a two-column grid, at most 54rem wide; `.agency-field-wide` spans both columns; `.agency-form-actions` has a top border.
- `.payment-form` is at most 36rem wide.

### Guide form
- `.guide-line-card`: grid `minmax(190px,1.7fr)` followed by three `minmax(100px,1fr)` columns, radius 14, background `#fbfcff`.
- `.guide-line-result` value: green-light background, green-dark text, weight 750.
- `.guide-remove`: background `#fff5f3`, border `#f2c8c2`, text `#952e24`.
- `.guide-total`: green-light background, border `#b4dec0`, value `1.5rem`, weight 800.
- `.guide-error`: background `#fff1ef`, text `#962d23`.
- `.luxel-field-error`: `#a02d23`.
- Invalid inputs get border `#bb4238`.
- Custom select arrow; combobox and base-select styling (CSS:490-554).
- Breakpoints at 1100px and 680px.

### Login
- Page background `--sidec-bg`.
- `.login-shell` is two columns, at most 68rem wide, radius 1.4rem, shadow `0 1.5rem 4rem rgba(18,61,40,.12)`.
- `.login-story` has a green-dark background with a 3.2rem horizontal-line pattern.
- `.login-flow-step` is a vertical line with dot markers.
- `.login-submit` spans the full width, 3.3rem high.
- Status boxes: error `#fff0ed` / `#8c2f24`, success `#e9f5eb` / `#155c37`.
- At ≤48rem the story body is hidden.

---

## 24. Gaps and quirks worth carrying into the matrix
1. The confirm-view h1 (Delete / Deactivate / Reactivate agency or product) is literal English even in Spanish (B:309-310, 327-328).
2. The Users nav item appears only inside the admin views. On every other view, admins reach Users only through the dashboard "Manage users" link.
3. After "Mark as collected", the patched zones ignore the language: money is es-PE and the status is a raw enum.
4. Agency-detail collection labels show raw cents and a raw status.
5. The agencies and products totals are not number-formatted.
6. The mobile table labels in CSS are English only.
7. Not present in Luxel: PDF, reports, liquidation create/annul, guide edit/annul, a confirmation before marking a collection collected or toggling a user's status, and a dedicated empty-state message on lists.
