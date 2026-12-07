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
selected flows (section 4).

Known differences. They are conditions of every result, so please state them next to your numbers:
- **Visual design.** Luxel and Astro share one stylesheet and markup. The pinned Next.js keeps its own design, with the same
  palette but table layouts. Page weight and paint times include this.
- **API path.** Next.js and Astro call the backend's REST API. Luxel calls the backend's delegated read models and events
  (`/aegis/v1`) over the same database.
- **Token handling.** Next.js keeps the JWT in `localStorage` and calls `/api` from the browser. Astro keeps the JWT in
  an HttpOnly cookie and renders on the server. Luxel keeps an opaque HttpOnly session id, and the JWT never reaches the
  browser.
- **Features outside the selected flows differ.** Next.js has 15 report variants, batch liquidation and more PDFs.
  Luxel has stale-write refusal, idempotent writes, operator agency scope, a language switch and one-click "mark as
  collected". See `PARITY.md`. Count them as features. Do not time them.
- **Print.** Next.js has a print button that uses a hidden iframe. In Luxel and Astro, printing is the browser's print of
  the downloaded PDF.
- **Operator scope.** OPERADOR data visibility differs because of the API: Luxel scopes operators to assigned agencies,
  while the REST API does not. Time everything as ADMIN.

### 4. The selected flows (exact steps; identical function in all three)
Use ADMIN unless stated. Tag created values `cmp-…`.

**S1 Guide.** (1) Guías → new guide. The suggested number is editable, and the date defaults to today. (2) Pick an active
agency. Line 1: a product, quantity 10, price prefilled from the product, collection % 20. Line 2: another product,
quantity 5, % 30. Watch the line totals and the total. (3) Save. You land on the guide detail with 2 lines, status
"En venta", and inventory shows two outgoing movements. (4) Edit: line 1 quantity to 8, add a third line (quantity 2, 25 %),
then save. The detail shows 3 lines. (5) Annul (confirm): the status becomes "Anulada" and the stock returns. Reactivate (confirm):
the status is "En venta" again. (6) Saving with a duplicate guide number shows the backend message and keeps the draft.

**S2 Liquidation.** (1) From an "En venta" guide, start a liquidation. (2) Returns: line 1 = 3, line 2 = 0. Change line 2's
collection % and check that "precio a liquidar" = price × % / 100 (2 decimals), and that sold, % sold, subtotals and
"Total a cobrar" update. (3) Payment on account below the total, then save. You land on the liquidation detail ("Liquidado"). Its
collection is "Pendiente" with paid = payment on account, the guide's status is recalculated, and inventory shows the
return. (4) Annul (confirm): the liquidation and its collection become "Anulada", the guide status is recalculated, and
its lines can be liquidated again. (5) A payment on account above the total is refused, and nothing is saved.

**S3 Collection.** (1) Cobranzas → filter "Pendiente" → the S2 collection → register payment with total paid = previous + 10.00.
It stays "Pendiente". (2) Register payment = full amount, and it becomes "Cobrado". Amounts above the total, negative amounts
and amounts with 3 decimals are refused with a message.

**S4 Inventory.** (1) Inventario → the S1 product shows the automatic movements of S1 and S2, which are not editable. (2) As ADMIN,
register an incoming movement of 50 and edit it to 40. The stock follows. (3) As OPERADOR there is no create or edit control,
and forcing the URL or request is refused by the server.

**S5 Collection dashboard** (ADMIN). It shows 4 KPIs, bars of the 50 % estimate per month, bars per guide status with %,
a table per agency, and the top 10 debtors as bars. The numbers must match across the three. As OPERADOR it is refused.
Next.js opens the page and its API refuses the data; that is a recorded difference.

**S6 PDF.** "Descargar PDF" on the S1 guide and on the S2 liquidation gives `guia-<number>.pdf` and `liquidacion-<id>.pdf`.
Requests without a session or for out-of-scope records are refused.

Secondary shared flows (lists and simple CRUD) are listed in `PARITY.md` §3.

### 5. What to measure and how
Follow `METHOD.md`. Use our scripts (`docs/comparison/scripts/`) or your own tools, and say which.
- **Lab page load and interaction** (Lighthouse user flows or WebPageTest): TTFB, FCP, LCP, CLS, INP, JavaScript bytes
  (transfer and decoded), total transfer, request count. Use the mobile profile (Lighthouse default simulated throttling) and
  desktop, **cold** (new profile, empty cache) and **warm** (repeat visit). At least 15 runs per framework × flow ×
  profile × cache, interleaved across frameworks. Report the median, IQR, min and max.
- **Server under load** (k6 or equivalent): p50/p95/p99 latency, error rate and throughput for S1, S2 and S5 page sequences,
  one framework at a time (the backend is shared), with a ramp to 20 virtual users unless agreed otherwise.
- **Accessibility**: axe-core violations per screen of S1–S6, plus a keyboard-only pass of each flow with visible focus.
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
3. **Per-flow tables** (S1–S6, then secondary flows) for each profile and cache state:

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
la función de los flujos seleccionados (sección 4).

Diferencias conocidas. Son condiciones de cada resultado, así que indícalas junto a tus números:
- **Diseño visual.** Luxel y Astro comparten hoja de estilos y estructura. El Next.js fijado mantiene su propio diseño, con la misma
  paleta pero con tablas. El peso de página y los tiempos de pintado lo incluyen.
- **Ruta de la API.** Next.js y Astro llaman a la API REST del backend. Luxel llama a los modelos de lectura y eventos
  delegados del backend (`/aegis/v1`) sobre la misma base de datos.
- **Manejo del token.** Next.js guarda el JWT en `localStorage` y llama a `/api` desde el navegador. Astro guarda el JWT en
  una cookie HttpOnly y renderiza en el servidor. Luxel guarda un id de sesión opaco HttpOnly, y el JWT nunca llega al navegador.
- **Las funciones fuera de los flujos seleccionados difieren.** Next.js tiene 15 variantes de reportes, liquidación por lotes y más
  PDF. Luxel tiene rechazo de escrituras obsoletas, escrituras idempotentes, alcance de agencias por operador, cambio de idioma y
  "marcar como cobrada" en un clic. Ver `PARITY.md`. Cuéntalas como funciones. No las cronometres.
- **Impresión.** Next.js tiene un botón de imprimir que usa un iframe oculto. En Luxel y Astro, imprimir es la impresión del PDF
  descargado desde el navegador.
- **Alcance del operador.** La visibilidad de datos del OPERADOR difiere por la API: Luxel limita a los operadores a las agencias
  asignadas y la API REST no. Cronometra todo como ADMIN.

### 4. Los flujos seleccionados (pasos exactos; función idéntica en los tres)
Usa ADMIN salvo que se indique otra cosa. Marca los valores creados con `cmp-…`.

**S1 Guía.** (1) Guías → nueva guía. El número sugerido es editable y la fecha es hoy por defecto. (2) Elige una agencia activa.
Línea 1: un producto, cantidad 10, precio precargado del producto, % de cobro 20. Línea 2: otro producto, cantidad 5,
% 30. Observa los totales por línea y el total. (3) Guarda. Llegas al detalle de la guía con 2 líneas, estado "En venta",
y el inventario muestra dos salidas. (4) Edita: cantidad de la línea 1 a 8, añade una tercera línea (cantidad 2, 25 %) y
guarda. El detalle muestra 3 líneas. (5) Anula (confirmando): el estado pasa a "Anulada" y el stock vuelve. Reactiva (confirmando):
vuelve a "En venta". (6) Guardar con un número de guía duplicado muestra el mensaje del backend y conserva el borrador.

**S2 Liquidación.** (1) Desde una guía "En venta", inicia una liquidación. (2) Devoluciones: línea 1 = 3, línea 2 = 0.
Cambia el % de cobro de la línea 2 y comprueba que "precio a liquidar" = precio × % / 100 (2 decimales), y que vendido,
% de venta, subtotales y "Total a cobrar" se actualizan. (3) Pago a cuenta menor que el total y guarda. Llegas al detalle de la
liquidación ("Liquidado"). Su cobranza queda "Pendiente" con pagado = pago a cuenta, el estado de la guía se recalcula y el
inventario muestra la devolución. (4) Anula (confirmando): la liquidación y su cobranza pasan a "Anulada", el estado de la guía se
recalcula y sus líneas se pueden volver a liquidar. (5) Un pago a cuenta mayor que el total se rechaza y no se guarda nada.

**S3 Cobranza.** (1) Cobranzas → filtro "Pendiente" → la cobranza de S2 → registrar pago con total pagado = anterior + 10.00.
Sigue "Pendiente". (2) Registrar un pago = monto total y pasa a "Cobrado". Los importes mayores que el total, negativos o con
3 decimales se rechazan con un mensaje.

**S4 Inventario.** (1) Inventario → el producto de S1 muestra los movimientos automáticos de S1 y S2, que no son editables.
(2) Como ADMIN, registra un ingreso de 50 y edítalo a 40. El stock acompaña. (3) Como OPERADOR no hay control de alta ni de
edición, y forzar la URL o la petición lo rechaza el servidor.

**S5 Dashboard de cobranza** (ADMIN). Muestra 4 KPI, barras del estimado 50 % por mes, barras por estado de guía con %,
una tabla por agencia y las 10 agencias con más deuda en barras. Los números deben coincidir en los tres. Como OPERADOR
se rechaza. Next.js abre la página y su API rechaza los datos; es una diferencia registrada.

**S6 PDF.** "Descargar PDF" en la guía de S1 y en la liquidación de S2 da `guia-<número>.pdf` y `liquidacion-<id>.pdf`.
Las peticiones sin sesión o para registros fuera de alcance se rechazan.

Los flujos secundarios compartidos (listas y altas simples) están en `PARITY.md` §3.

### 5. Qué medir y cómo
Sigue `METHOD.md`. Usa nuestros scripts (`docs/comparison/scripts/`) o tus herramientas, e indica cuáles.
- **Carga de página e interacción en laboratorio** (flujos de usuario de Lighthouse o WebPageTest): TTFB, FCP, LCP, CLS,
  INP, bytes de JavaScript (transferidos y decodificados), transferencia total y número de peticiones. Usa el perfil móvil
  (throttling simulado por defecto de Lighthouse) y escritorio, **en frío** (perfil nuevo, caché vacía) y **en caliente**
  (visita repetida). Al menos 15 corridas por framework × flujo × perfil × caché, intercaladas entre frameworks. Informa la
  mediana, el IQR, el mínimo y el máximo.
- **Servidor bajo carga** (k6 o equivalente): latencia p50/p95/p99, tasa de errores y rendimiento para las secuencias de
  páginas de S1, S2 y S5, un framework a la vez (el backend es compartido), con una rampa hasta 20 usuarios virtuales salvo
  acuerdo distinto.
- **Accesibilidad**: violaciones de axe-core por pantalla de S1–S6 y un recorrido de cada flujo solo con teclado y foco visible.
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
3. **Tablas por flujo** (S1–S6, luego los secundarios) para cada perfil y estado de caché:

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
