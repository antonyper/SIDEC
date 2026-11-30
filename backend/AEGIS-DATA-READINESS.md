# Aegis data readiness for SIDEC

Reviewed against Aegis `97b4dae` and SIDEC's vendored `24b89ec` on 2026-11-30. SIDEC serves only the DOM variant. Aegis can render server-paged collections, bounded select options, fixed column charts, polling, and server-owned form state. The current vendored version is one commit behind; the newer commit adds shared dynamic surfaces and cluster behavior, without changing these read-model contracts.

## Ready now

`GET /aegis/v1/views/collections` prepares the global collections list. It accepts `query`, `status`, `sort`, `page`, and `size` (at most 30). It returns collection rows, an exact filtered count, an outstanding total in cents, and bounded status and sort options. The query joins collection, liquidation, guide, and agency in a read-only snapshot, excludes deleted agencies, and applies `aegis_agency_access` for operators. It returns totals even when the requested page is empty. `collection.open` checks access before selecting a row. The Aegis UI does not yet consume this view.

Existing Aegis views already prepare the agency list, agency detail, and collection detail. Existing FastAPI endpoints remain available for other domains, but their unrestricted list responses are not substitutes for scoped Aegis view contracts.

## Next backend slices

| Priority | Area | Backend data to prepare | Rule or dependency |
|---|---|---|---|
| 1 | Global collections UI | Bind the ready `collections` view to a DOM collection, filters, pager, and `collection.open` action. | Keep search, sort, count, totals, and authorization on the server. |
| 1 | Guides | Paged list; per-guide detail with line items; bounded agency and product options; server-calculated quantities and amounts. | Preserve the guide service's reconciliation and state transitions. Operator results must be scoped to assigned agencies. |
| 1 | Liquidations | Paged list; guide-specific draft with current lines, stock, totals, and eligible actions; detail view. | Reuse liquidation service for stock effects and annulment. Re-read stock and row versions before each write. |
| 2 | Inventory | Paged stock summary and movement history; product filter options. | Manual movement actions are admin-only; generated movements are not freely editable. |
| 2 | Products and agencies | Paged lists, detail snapshots, bounded form options, and versioned edit events. | Keep soft deletion and existing validation in backend services. |
| 2 | Reports | Server-owned chart series and summary values, with bounded date filters; PDF download links. | Existing report routes require admin. PDFs remain server generated. Poll only where freshness warrants the requests. |
| 2 | Users and access | Admin-only user list, edit form data, assigned agency options, and access changes. | Link operator assignments to `aegis_agency_access`; do not reveal users to operators. |
| 3 | Partial payments | An amount event with optimistic version check, idempotent event claim, and backend recalculation. | `CobranzaService.update` currently stores the cumulative paid amount. The Aegis action currently marks the whole remaining balance paid. A payment history needs a separate ledger and migration before it can be shown truthfully. |
| 3 | Sessions | Persistent host sessions, stable signing keys, logout, and restart recovery. | Aegis has a PostgreSQL session-store example, but SIDEC's host still uses a process-local map. Multi-replica deployment requires a shared store and stable key provisioning. |

## Framework boundaries

- Row select options cannot currently be changed by a server event inside an existing collection row. Use a bounded zone-level selector or a server-provided detail form until Aegis supports row option updates.
- Dynamic surfaces and Canvas fallback do not render collection row templates. Keep SIDEC business tables on the DOM variant.
- Charts are fixed column and bar components. Prepare simple series and totals on the server; keep complex report tables and PDFs in backend routes.
- Aegis uses request/response. Polling is available; push over SSE or WebSocket is not. Use polling selectively for dashboards.
- The current host session map and signing key are single-process. The framework's shared-store example is not yet integrated into SIDEC.

No business data migration is required for the new collections read model. Its view is additive and read-only. The remaining actions need explicit view contracts, server authorization, version checks, and integration tests before exposing them in the frontend.
