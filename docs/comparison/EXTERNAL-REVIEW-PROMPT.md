# External review prompt / Prompt para la revisión externa

> Draft for the owner's review. Not sent yet. / Borrador para revisión del propietario. Aún no enviado.
> The tester credentials are sent separately through a one-time secret link. They are never in this file.
> Las credenciales de prueba se envían aparte mediante un enlace secreto de un solo uso. Nunca están en este archivo.

- [English](#english)
- [Español](#español)

---

## English

### 1. Your task
You are an independent analyst. Compare three web frontends that implement **the same application** (SIDEC, a
publication distribution and consignment system) against **the same backend and the same database**:

| Label | URL | Framework |
|---|---|---|
| Luxel | https://sidec.tyc-iasolutions.com | Luxel 0.2.0-beta.2 |
| Next.js | https://sidecnext.tyc-iasolutions.com | Next.js 16 (a pinned, unchanged build) |
| Astro | https://sidecastro.tyc-iasolutions.com | Astro 7.4 (server rendering, Node adapter) |

The owner of Luxel commissioned this comparison and will publish your findings, **including ties and losses for
Luxel**. Your report is the verdict. Our own measurements are only a baseline that you should check.

**Do not trust our baseline. Reproduce it.** If your numbers differ from ours, yours stand, with your conditions.

### 2. Access
- You receive one ADMIN tester account (user name and password) through a separate one-time secret link. The same
  account works on all three sites. Keep it only in your shell environment
  (`SIDEC_TESTER_USER`, `SIDEC_TESTER_PASSWORD`). Do not put it in files, reports or screenshots.
- To test role rules, ask us for an OPERADOR account too. It is also sent separately.
- The data is a shared demo dataset. Write flows create records. Tag everything you create with `cmp-<your initials>-<run>`
  and do not modify or delete other records. Tell us before a high-load test so the run does not overlap with another.
- The sources are in the repository IntiOps/SIDEC (`frontend/` = Luxel, commit `9a4dfc1` `frontend/` = Next.js,
  `frontend-astro/` = Astro). Read access is granted on request. Design decisions of the Astro build, open for you to
  challenge: `frontend-astro/DECISIONS.md`.

### 3. What is the same and what is not (fairness notes)
Same: the backend service, the database, the Cloudflare edge and tunnel, the Envoy gateway, the container limits
(CPU 50m request / 500m limit, memory 128Mi / 512Mi, one replica each), the Spanish UI, and the function of the
ten heavy flows (section 4).

Known differences. They are conditions of every result, so please state them next to your numbers:
- **Visual design.** All three render the same screens, markup and stylesheet on the ten flows (parity checked per view,
  pixel difference against Luxel 0.2–1.3%). Luxel adds an "English" language button (an open gap).
- **API path.** Next.js and Astro call the backend's REST API. Luxel calls the backend's delegated read models and events
  (`/aegis/v1`) over the same database.
- **Token handling.** Next.js keeps the JWT in `localStorage` and calls `/api` from the browser. Astro keeps the JWT in
  an HttpOnly cookie and renders on the server. Luxel keeps an opaque HttpOnly session id, and the JWT never reaches the
  browser.
- **Features outside the ten flows differ.** Next.js has 15 report variants, batch liquidation and more PDFs.
  Luxel has stale-write refusal, idempotent writes, operator agency scope, a language switch and one-click "mark as
  collected". See `PARITY.md`. Count them as features. Do not time them.
- **Operator scope.** OPERADOR data visibility differs because of the API: Luxel scopes operators to assigned agencies,
  while the REST API does not. Time everything as ADMIN.

### 4. The ten heavy flows (exact steps; the same steps in all three)
Use ADMIN unless stated. Tag created values `cmp-…`. Measure only these ten.

| ID | Flow | Steps (ADMIN, Spanish UI; created values tagged `cmp-<run>`) | Why it is heavy |
|---|---|---|---|
| F1 | S5 Dashboard de cobranza | Reportes → the dashboard. Check the 4 KPIs ("Estimado 50% total", "Deuda por cobrar", "Guías vencidas (30 días)", "Estimado 50% guías vencidas"), the bars "Estimado 50% por mes" and "Estimado por estado de guía" (amount and %), the table "Estimado por agencia", at most 10 bars in "Top 10 agencias con más deuda", and the pager (months and agencies, 20 per page). OPERADOR: no dashboard data. | Heaviest read: two report endpoints, aggregation by month, state, agency and debtor, four charts and a table |
| F2 | S1a Nueva guía | Guías → "Nueva guía": the suggested number is editable and the date is today in Lima. Agencia Miraflores. Line 1 El Comercio (price prefilled 3.50) qty 10, % 20; "+ Añadir producto"; line 2 Gestión (4.00) qty 5, % 30. Line totals 7.00 and 6.00, total 13.00. "Crear guía" → detail, "En venta", two lines. | Longest form: repeatable lines, server-prefilled prices, live totals, server validation |
| F3 | S1b Editar guía | On the F2-style guide: "Editar" → line 1 qty 8, add Perú21 qty 2, % 25 → "Guardar cambios" → three lines, line 1 at 8. The kardex shows the reconciliation (Devolución 10, Salida guía 8, "Ajuste por edición de guía"). Then a duplicate number (G000011) is refused with the backend message and the draft is kept. | Line reconciliation by `detalle_guia_id`, stock adjustments, server error round-trip keeping the draft |
| F4 | S1c Anular + reactivar guía | Guide detail → "Anular" → confirmation → "Anular guía": "Anulada", no "Editar", the kardex shows the return of 10 ("Guía anulada"). Then "Reactivar" → "Reactivar guía": "En venta", the kardex shows a new dispatch of 10 ("Guía reactivada"). | Two state transitions, each moving stock, with confirmation screens |
| F5 | S2a Nueva liquidación | From the "En venta" guide → "Liquidar": returns 3 and 0; line 2 % cobro 30 → 35 (precio a liquidar 1.40); total S/ 11.90; observación; pago a cuenta 1.00 → "Crear liquidación" → detail "Liquidado" with a "Pendiente" collection; the kardex shows Devolución 3. | Per-line money math (returns, sold, % cobro, price), implicit collection, guide state recalculated, stock effect |
| F6 | S2b Liquidación: detalle + anular | Liquidaciones → search the guide number → "Abrir": the Cobranza block shows Monto total S/ 11.90, A cuenta S/ 1.00, Saldo pendiente S/ 10.90. "Anular" → confirmation → "Anular liquidación" → "Anulada" (its collection too). | Detail joining liquidation, guide and collection; annulment cascading to collection, guide state and stock |
| F7 | S3 Cobranza parcial hasta COBRADO | Cobranzas → Estado "Pendiente", "Agencia o guía" = the guide → "Aplicar filtros" → "Abrir" → "Registrar pago". Refused in the form status: above the total and negative ("El importe pagado debe estar entre cero y el total de la cobranza."), 3 decimals ("Usa como máximo dos decimales."). Total paid = previous + 10.00 → still "Pendiente"; then the full amount → "Cobrado". | Money validation (range, decimals) with exact messages, cumulative amount, state change |
| F8 | S4a Kardex del producto | Inventario → El Comercio → "Abrir": the kardex lists the guide dispatch (Salida guía 10) and the liquidation return (Devolución 3), and the Inventario stock equals the stock before the fixtures − 10 + 3. | Derived stock (never stored), long paged movement list with localized kinds |
| F9 | S4b Movimiento manual ADMIN: crear + editar | Kardex → "Registrar movimiento manual": Tipo "Stock recibido" (INGRESO), Cantidad 50, Notas tag → "Guardar movimiento": stock +50. "Editar" on that movement → 40 → stock = before + 40. OPERADOR: no create or edit control. | Role rule (ADMIN only), edit of an existing movement, stock recomputed |
| F10 | Login → guías con búsqueda → detalle | /login → Usuario, Contraseña → "Iniciar sesión" → shell. Guías → "Buscar por código o nombre" = G000011 → "Buscar" → "Abrir" → "Guía G000011" with its lines. | Session creation plus a list with a server search and a detail: the path every user takes first |

S6 PDF is excluded by the owner's decision (all three offer "Descargar PDF"; it is not timed).
Fixtures: F3, F4 and F5 start from a tagged two-line guide created as in F2; F6, F7 and F8 also from its liquidation created as in F5.
Our driver for these steps is `docs/comparison/scripts/flows/luxel.mjs` (shared by all three).

### 5. What to measure and how
Follow `METHOD.md`. Use our scripts (`docs/comparison/scripts/`) or your own tools, and say which.
- **Lab page load and interaction** (Lighthouse user flows or WebPageTest): TTFB, FCP, LCP, CLS, INP, JavaScript bytes
  (transfer and decoded), total transfer, request count. Use the mobile profile (Lighthouse default simulated throttling) and
  desktop, **cold** (new profile, empty cache) and **warm** (repeat visit). At least 15 runs per framework × flow ×
  profile × cache, interleaved across frameworks. Report the median, IQR, min and max.
- **Server under load** (k6 or equivalent): p50/p95/p99 latency, error rate and throughput for the F2, F5 and F1 page sequences,
  one framework at a time (the backend is shared), with a ramp to 20 virtual users unless agreed otherwise.
- **Accessibility**: axe-core violations per screen of F1–F10, plus a keyboard-only pass of each flow with visible focus.
- **Security headers** and **token handling** (what page JavaScript can read after login).
- **Code and build** (needs source access): lines of code, client assets per page, image size, build time, and the time
  to make one fixed change (add the "Dirección" column to the agencies list and detail) in each framework.
- Record for every number: date and time (UTC), your location and network, the Cloudflare POP (the `cf-ray` suffix),
  browser version, device profile, cold or warm, number of runs, and the commit or image if you have source access.

### 6. Try to break it
For each frontend, and on the selected flows in particular:
- **Token handling**: can page scripts read the session token? Does logout end the session on the server? Does an old
  token or cookie still work? Can a session be fixed or replayed from another browser?
- **Stale and duplicate writes**: open the same guide, liquidation or collection in two tabs and save in both. Double-click
  save. Replay a captured write request. Does any frontend apply a write twice or overwrite newer data silently?
- **Parameter keys**: change ids in URLs, forms or event payloads to records you did not open, or that belong to an
  agency outside an operator's scope. Change hidden fields (prices, percentages, amounts).
- **Role rules**: as OPERADOR, try the dashboard, user management, manual inventory movements, and PDFs, through the UI and
  by direct requests.
- **Error states**: backend errors (duplicate number, amount above total), session expiry in the middle of a form, a slow
  or failed network, JavaScript disabled, and the browser back button after a write.
- Report each finding with steps, the expected result, the observed result, and severity. Do not test denial of service,
  do not scan beyond the three hostnames, and stop if you reach data you were not given.

### 7. Report template
1. **Summary**: one paragraph per framework, plus a verdict table per metric (win / tie / loss, ties when the IQRs overlap).
2. **Conditions**: setup, tools and versions, location, dates, and anything that differed from `METHOD.md`.
3. **Per-flow tables** (F1–F10) for each profile and cache state:

   | Metric | Luxel median [IQR] | Next.js median [IQR] | Astro median [IQR] | Verdict | Runs | Raw data |
   |---|---|---|---|---|---|---|

4. **Load test**: latency percentiles, errors and throughput per framework, plus your observations.
5. **Accessibility and keyboard**: violations by impact per screen, and keyboard pass or fail per step.
6. **Security and token handling**: findings with severity and reproduction steps.
7. **Code and build** (if you had source access), and the change-time task with the diffs.
8. **Features outside the comparison**: what each frontend has that the others do not.
9. **Disagreements with our baseline**: where your numbers differ and your explanation.
10. **Raw data**: all raw files (Lighthouse JSON, k6 output, axe JSON, HAR with credentials removed) or a link to them.

Please send us the draft before publishing it anywhere. We will publish your report as written, and we may add a
reply clearly marked as ours.

---

## Español

### 1. Tu tarea
Eres un analista independiente. Compara tres frontends web que implementan **la misma aplicación** (SIDEC, un sistema
de distribución y consignación de publicaciones) contra **el mismo backend y la misma base de datos**:

| Etiqueta | URL | Framework |
|---|---|---|
| Luxel | https://sidec.tyc-iasolutions.com | Luxel 0.2.0-beta.2 |
| Next.js | https://sidecnext.tyc-iasolutions.com | Next.js 16 (una build fijada, sin cambios) |
| Astro | https://sidecastro.tyc-iasolutions.com | Astro 7.4 (renderizado en servidor, adaptador Node) |

El propietario de Luxel encarga esta comparación y publicará tus resultados, **incluidos los empates y las derrotas de
Luxel**. Tu informe es el veredicto. Nuestras propias mediciones son solo una línea base que debes verificar.

**No confíes en nuestra línea base. Reprodúcela.** Si tus números difieren de los nuestros, valen los tuyos, con tus condiciones.

### 2. Acceso
- Recibirás una cuenta de prueba ADMIN (usuario y contraseña) mediante un enlace secreto de un solo uso, por separado.
  La misma cuenta sirve en los tres sitios. Guárdala solo en las variables de entorno de tu shell
  (`SIDEC_TESTER_USER`, `SIDEC_TESTER_PASSWORD`). No la pongas en archivos, informes ni capturas.
- Para probar reglas de rol, pídenos también una cuenta OPERADOR. También se envía por separado.
- Los datos son un conjunto demo compartido. Los flujos de escritura crean registros. Marca todo lo que crees con
  `cmp-<tus iniciales>-<corrida>` y no modifiques ni borres otros registros. Avísanos antes de una prueba de carga alta
  para que no coincida con otra.
- El código está en el repositorio IntiOps/SIDEC (`frontend/` = Luxel, commit `9a4dfc1` `frontend/` = Next.js,
  `frontend-astro/` = Astro). El acceso de lectura se da a petición. Las decisiones de diseño de la versión Astro, abiertas
  a tu crítica: `frontend-astro/DECISIONS.md`.

### 3. Qué es igual y qué no (notas de equidad)
Igual: el servicio backend, la base de datos, el borde y túnel de Cloudflare, el gateway Envoy, los límites del
contenedor (CPU 50m de reserva / 500m de límite, memoria 128Mi / 512Mi, una réplica cada uno), la interfaz en español y
la función de los diez flujos pesados (sección 4).

Diferencias conocidas. Son condiciones de cada resultado, así que indícalas junto a tus números:
- **Diseño visual.** Los tres muestran las mismas pantallas, estructura y hoja de estilos en los diez flujos (paridad revisada por
  vista, diferencia de píxeles frente a Luxel de 0.2–1.3%). Luxel añade un botón de idioma "English" (una brecha abierta).
- **Ruta de la API.** Next.js y Astro llaman a la API REST del backend. Luxel llama a los modelos de lectura y eventos
  delegados del backend (`/aegis/v1`) sobre la misma base de datos.
- **Manejo del token.** Next.js guarda el JWT en `localStorage` y llama a `/api` desde el navegador. Astro guarda el JWT en
  una cookie HttpOnly y renderiza en el servidor. Luxel guarda un id de sesión opaco HttpOnly, y el JWT nunca llega al navegador.
- **Las funciones fuera de los diez flujos difieren.** Next.js tiene 15 variantes de reportes, liquidación por lotes y más
  PDF. Luxel tiene rechazo de escrituras obsoletas, escrituras idempotentes, alcance de agencias por operador, cambio de idioma y
  "marcar como cobrada" en un clic. Ver `PARITY.md`. Cuéntalas como funciones. No las cronometres.
- **Alcance del operador.** La visibilidad de datos del OPERADOR difiere por la API: Luxel limita a los operadores a las agencias
  asignadas y la API REST no. Cronometra todo como ADMIN.

### 4. Los diez flujos pesados (pasos exactos; los mismos pasos en los tres)
Usa ADMIN salvo que se indique otra cosa. Marca los valores creados con `cmp-…`. Mide solo estos diez.

| ID | Flujo | Pasos (ADMIN, interfaz en español; valores creados marcados `cmp-<run>`) | Por qué es pesado |
|---|---|---|---|
| F1 | S5 Dashboard de cobranza | Reportes → el dashboard. Revisa los 4 KPI ("Estimado 50% total", "Deuda por cobrar", "Guías vencidas (30 días)", "Estimado 50% guías vencidas"), las barras "Estimado 50% por mes" y "Estimado por estado de guía" (importe y %), la tabla "Estimado por agencia", como máximo 10 barras en "Top 10 agencias con más deuda" y el paginador (meses y agencias, 20 por página). OPERADOR: sin datos del dashboard. | La lectura más pesada: dos endpoints de reportes, agregación por mes, estado, agencia y deudor, cuatro gráficos y una tabla |
| F2 | S1a Nueva guía | Guías → "Nueva guía": el número sugerido es editable y la fecha es hoy en Lima. Agencia Miraflores. Línea 1 El Comercio (precio precargado 3.50) cant. 10, % 20; "+ Añadir producto"; línea 2 Gestión (4.00) cant. 5, % 30. Totales por línea 7.00 y 6.00, total 13.00. "Crear guía" → detalle, "En venta", dos líneas. | El formulario más largo: líneas repetibles, precios precargados por el servidor, totales en vivo, validación en servidor |
| F3 | S1b Editar guía | Sobre la guía de F2: "Editar" → línea 1 cant. 8, añade Perú21 cant. 2, % 25 → "Guardar cambios" → tres líneas, la 1 en 8. El kardex muestra la conciliación (Devolución 10, Salida guía 8, "Ajuste por edición de guía"). Luego un número duplicado (G000011) se rechaza con el mensaje del backend y se conserva el borrador. | Conciliación de líneas por `detalle_guia_id`, ajustes de stock, error del servidor que conserva el borrador |
| F4 | S1c Anular + reactivar guía | Detalle de la guía → "Anular" → confirmación → "Anular guía": "Anulada", sin "Editar", el kardex muestra la devolución de 10 ("Guía anulada"). Luego "Reactivar" → "Reactivar guía": "En venta", el kardex muestra una nueva salida de 10 ("Guía reactivada"). | Dos transiciones de estado, cada una mueve stock, con pantallas de confirmación |
| F5 | S2a Nueva liquidación | Desde la guía "En venta" → "Liquidar": devoluciones 3 y 0; % cobro de la línea 2 de 30 a 35 (precio a liquidar 1.40); total S/ 11.90; observación; pago a cuenta 1.00 → "Crear liquidación" → detalle "Liquidado" con cobranza "Pendiente"; el kardex muestra Devolución 3. | Cálculo de dinero por línea (devoluciones, vendido, % cobro, precio), cobranza implícita, estado de la guía recalculado, efecto en stock |
| F6 | S2b Liquidación: detalle + anular | Liquidaciones → busca el número de guía → "Abrir": el bloque Cobranza muestra Monto total S/ 11.90, A cuenta S/ 1.00, Saldo pendiente S/ 10.90. "Anular" → confirmación → "Anular liquidación" → "Anulada" (también su cobranza). | Detalle que une liquidación, guía y cobranza; la anulación se propaga a cobranza, estado de la guía y stock |
| F7 | S3 Cobranza parcial hasta COBRADO | Cobranzas → Estado "Pendiente", "Agencia o guía" = la guía → "Aplicar filtros" → "Abrir" → "Registrar pago". Rechazos en el estado del formulario: por encima del total y negativo ("El importe pagado debe estar entre cero y el total de la cobranza."), 3 decimales ("Usa como máximo dos decimales."). Total pagado = anterior + 10.00 → sigue "Pendiente"; luego el monto completo → "Cobrado". | Validación de dinero (rango, decimales) con mensajes exactos, importe acumulado, cambio de estado |
| F8 | S4a Kardex del producto | Inventario → El Comercio → "Abrir": el kardex lista la salida de la guía (Salida guía 10) y la devolución de la liquidación (Devolución 3), y el stock de Inventario es el de antes de los datos de prueba − 10 + 3. | Stock derivado (nunca guardado), lista larga y paginada de movimientos con tipos localizados |
| F9 | S4b Movimiento manual ADMIN: crear + editar | Kardex → "Registrar movimiento manual": Tipo "Stock recibido" (INGRESO), Cantidad 50, Notas con la marca → "Guardar movimiento": stock +50. "Editar" en ese movimiento → 40 → stock = antes + 40. OPERADOR: sin control para crear ni editar. | Regla de rol (solo ADMIN), edición de un movimiento existente, stock recalculado |
| F10 | Login → guías con búsqueda → detalle | /login → Usuario, Contraseña → "Iniciar sesión" → shell. Guías → "Buscar por código o nombre" = G000011 → "Buscar" → "Abrir" → "Guía G000011" con sus líneas. | Creación de sesión más una lista con búsqueda en servidor y un detalle: el camino que todo usuario hace primero |

S6 PDF queda fuera por decisión del propietario (los tres ofrecen "Descargar PDF"; no se cronometra).
Datos de prueba: F3, F4 y F5 parten de una guía marcada de dos líneas creada como en F2; F6, F7 y F8 además de su liquidación creada como en F5.
Nuestro driver de estos pasos es `docs/comparison/scripts/flows/luxel.mjs` (compartido por los tres).

### 5. Qué medir y cómo
Sigue `METHOD.md`. Usa nuestros scripts (`docs/comparison/scripts/`) o tus herramientas, e indica cuáles.
- **Carga de página e interacción en laboratorio** (flujos de usuario de Lighthouse o WebPageTest): TTFB, FCP, LCP, CLS,
  INP, bytes de JavaScript (transferidos y decodificados), transferencia total y número de peticiones. Usa el perfil móvil
  (throttling simulado por defecto de Lighthouse) y escritorio, **en frío** (perfil nuevo, caché vacía) y **en caliente**
  (visita repetida). Al menos 15 corridas por framework × flujo × perfil × caché, intercaladas entre frameworks. Informa la
  mediana, el IQR, el mínimo y el máximo.
- **Servidor bajo carga** (k6 o equivalente): latencia p50/p95/p99, tasa de errores y rendimiento para las secuencias de
  páginas de F2, F5 y F1, un framework a la vez (el backend es compartido), con una rampa hasta 20 usuarios virtuales salvo
  acuerdo distinto.
- **Accesibilidad**: violaciones de axe-core por pantalla de F1–F10 y un recorrido de cada flujo solo con teclado y foco visible.
- **Cabeceras de seguridad** y **manejo del token** (qué puede leer el JavaScript de la página tras iniciar sesión).
- **Código y build** (requiere acceso al código): líneas de código, recursos de cliente por página, tamaño de imagen, tiempo de
  build y el tiempo para hacer un cambio fijo (añadir la columna "Dirección" a la lista y al detalle de agencias) en cada framework.
- Registra para cada número: fecha y hora (UTC), tu ubicación y red, el POP de Cloudflare (sufijo de `cf-ray`), versión del
  navegador, perfil de dispositivo, frío o caliente, número de corridas, y el commit o la imagen si tienes acceso al código.

### 6. Intenta romperlo
En cada frontend, y sobre todo en los flujos seleccionados:
- **Manejo del token**: ¿pueden los scripts de la página leer el token de sesión? ¿El cierre de sesión termina la sesión en el
  servidor? ¿Sigue funcionando un token o una cookie antiguos? ¿Se puede fijar o reutilizar una sesión desde otro navegador?
- **Escrituras obsoletas y duplicadas**: abre la misma guía, liquidación o cobranza en dos pestañas y guarda en ambas. Haz
  doble clic en guardar. Reenvía una petición de escritura capturada. ¿Algún frontend aplica una escritura dos veces o
  sobrescribe datos más nuevos sin avisar?
- **Claves de parámetros**: cambia ids en URLs, formularios o cargas de eventos por registros que no abriste, o que
  pertenecen a una agencia fuera del alcance de un operador. Cambia campos ocultos (precios, porcentajes, importes).
- **Reglas de rol**: como OPERADOR, intenta el dashboard, la gestión de usuarios, los movimientos manuales de inventario y los
  PDF, por la interfaz y con peticiones directas.
- **Estados de error**: errores del backend (número duplicado, importe mayor que el total), sesión caducada a mitad de un
  formulario, red lenta o caída, JavaScript desactivado y el botón atrás del navegador después de una escritura.
- Informa cada hallazgo con pasos, resultado esperado, resultado observado y severidad. No pruebes denegación de servicio,
  no escanees más allá de los tres nombres de host y detente si llegas a datos que no se te dieron.

### 7. Plantilla del informe
1. **Resumen**: un párrafo por framework y una tabla de veredicto por métrica (gana / empate / pierde; empate cuando los IQR
   se solapan).
2. **Condiciones**: montaje, herramientas y versiones, ubicación, fechas y todo lo que difiera de `METHOD.md`.
3. **Tablas por flujo** (F1–F10) para cada perfil y estado de caché:

   | Métrica | Luxel mediana [IQR] | Next.js mediana [IQR] | Astro mediana [IQR] | Veredicto | Corridas | Datos en bruto |
   |---|---|---|---|---|---|---|

4. **Prueba de carga**: percentiles de latencia, errores y rendimiento por framework, y tus observaciones.
5. **Accesibilidad y teclado**: violaciones por impacto y pantalla, y el resultado (pasa o falla) del teclado por paso.
6. **Seguridad y manejo del token**: hallazgos con severidad y pasos para reproducirlos.
7. **Código y build** (si tuviste acceso al código), y la tarea de tiempo de cambio con los diffs.
8. **Funciones fuera de la comparación**: qué tiene cada frontend que los otros no.
9. **Desacuerdos con nuestra línea base**: dónde difieren tus números y tu explicación.
10. **Datos en bruto**: todos los archivos (JSON de Lighthouse, salida de k6, JSON de axe, HAR sin credenciales) o un enlace a ellos.

Envíanos el borrador antes de publicarlo en cualquier sitio. Publicaremos tu informe tal como lo escribas, y podremos
añadir una respuesta claramente marcada como nuestra.
