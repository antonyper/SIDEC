"use client";

import { useSearchParams } from "next/navigation";
import { Loading, Status } from "@/components/flows/Feedback";
import { Pager, RegisterMeta, RegisterTable, paginate, useRegisterQuery } from "@/components/flows/Register";
import { useResource } from "@/components/flows/use-resource";
import { collectionSorts, ESTADO_COBRANZA_LABEL, listarCobranzas, sortCollections } from "@/lib/cobranzas";
import { matchesQuery, money } from "@/lib/flow-format";
import { listarGuias } from "@/lib/guias";
import { listarLiquidaciones } from "@/lib/liquidaciones";

const columns = ["Guía", "Agencia", "Estado", "Importe", "Pagado", "Pendiente"];
const load = () => Promise.all([listarCobranzas(), listarLiquidaciones(), listarGuias()]);

export default function CobranzasPage() {
  const { q, status, requestedPage } = useRegisterQuery();
  const sortParam = useSearchParams().get("sort");
  const sort = sortParam && Object.hasOwn(collectionSorts, sortParam) ? sortParam as keyof typeof collectionSorts : "recent";
  const state = Object.hasOwn(ESTADO_COBRANZA_LABEL, status) ? status : "";
  const { data, loading, error } = useResource("collections", load, "No se pudo cargar la lista de cobranzas.");
  const [collections, liquidations, guides] = data ?? [[], [], []];
  const guideNumbers = new Map(guides.map(({ id, numero_guia }) => [id, numero_guia]));
  const liquidationGuides = new Map(liquidations.map(({ id, guia_id }) => [id, guideNumbers.get(guia_id)]));
  const matching = collections.filter((item) => !state || item.estado === state)
    .map((item) => ({ ...item, guide: liquidationGuides.get(item.liquidacion_id) }))
    .filter((item) => matchesQuery(q, item.guide, item.agencia_nombre))
    .sort((a, b) => sortCollections(a, b, sort));

  const pendingCents = matching.reduce((sum, item) =>
    item.estado === "PENDIENTE" ? sum + Math.round(Number(item.monto_pendiente) * 100) : sum, 0);
  const { rows, page, total, hasNext } = paginate(matching, requestedPage);

  return (
    <>
      <h1 className="workspace-title">Cobranzas</h1>
      <p className="workspace-intro">Controla los saldos y registra los pagos.</p>
      <form key={JSON.stringify([q, state, sort])} className="agency-filters collections-filters" method="GET" action="/cobranzas">
        <div>
          <label htmlFor="catalog-query">Agencia o guía</label>
          <input id="catalog-query" name="q" type="text" maxLength={80} autoComplete="off" defaultValue={q} />
        </div>
        <div>
          <label htmlFor="catalog-status">Estado</label>
          <select id="catalog-status" name="estado" defaultValue={state}>
            <option value="">Todos los estados</option>
            {Object.entries(ESTADO_COBRANZA_LABEL).map(([value, label]) => (
              <option key={value} value={value}>{value === "ANULADA" ? "Anulado" : label}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="collection-sort">Ordenar por</label>
          <select id="collection-sort" name="sort" defaultValue={sort}>
            {Object.entries(collectionSorts).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </div>
        <button className="button agency-filter-action" type="submit">Aplicar filtros</button>
      </form>
      {loading ? <Loading /> : <>
        <div className="collections-overview">
          <RegisterMeta label="Cobranzas" total={total.toLocaleString("es-PE")} page={page} />
          <div className="collections-due"><span>Pendiente en resultados</span><span>{money(pendingCents / 100)}</span></div>
        </div>
        <RegisterTable label="Cobranzas" className="collections-table" columns={columns} numericColumns={[3, 4, 5]}
          rows={rows.map((item) => ({
            href: `/cobranzas/${item.id}`,
            cells: [item.guide || "—", item.agencia_nombre || "—", ESTADO_COBRANZA_LABEL[item.estado],
              money(item.monto), money(item.monto_pagado), money(item.monto_pendiente)],
          }))} />
        <Pager page={page} hasNext={hasNext} />
      </>}
      <Status error={error} />
    </>
  );
}
