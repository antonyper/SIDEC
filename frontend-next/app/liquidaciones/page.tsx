"use client";

import Link from "next/link";
import { Loading, Status } from "@/components/flows/Feedback";
import { Pager, RegisterMeta, RegisterTable, SearchForm, paginate, useRegisterQuery } from "@/components/flows/Register";
import { useResource } from "@/components/flows/use-resource";
import { listarAgencias } from "@/lib/agencias";
import { isoDate, matchesQuery, newestFirst } from "@/lib/flow-format";
import { listarGuias } from "@/lib/guias";
import { ESTADO_LIQUIDACION_LABEL, listarLiquidaciones } from "@/lib/liquidaciones";

const load = () => Promise.all([listarLiquidaciones(), listarGuias(), listarAgencias()]);

export default function LiquidacionesPage() {
  const { q, requestedPage } = useRegisterQuery();
  const { data, loading, error } = useResource("liquidations", load);
  const [liquidations, guides, agencies] = data ?? [[], [], []];
  const guideById = new Map(guides.map((guide) => [guide.id, guide]));
  const agencyNames = new Map(agencies.map(({ id, nombre }) => [id, nombre]));
  const matching = liquidations.map((item) => {
    const guide = guideById.get(item.guia_id);
    return { ...item, code: guide?.numero_guia, agency: guide && agencyNames.get(guide.agencia_id) };
  }).filter(({ code, agency }) => matchesQuery(q, code, agency)).sort(newestFirst);
  const { rows, page, total, hasNext } = paginate(matching, requestedPage);

  return (
    <>
      <div className="guide-page-heading">
        <h1 className="workspace-title">Liquidaciones</h1>
        <Link className="button" href="/liquidaciones/nueva">Nueva liquidación</Link>
      </div>
      <p className="workspace-intro">Revisa las liquidaciones y devoluciones.</p>
      <SearchForm id="liquidations" className="agency-filters catalog-filters" q={q} />
      {loading ? <Loading /> : <>
        <RegisterMeta label="Liquidaciones" total={total} page={page} />
        <RegisterTable label="Liquidaciones" className="catalog-table" columns={["Guía", "Agencia", "Fecha", "Estado"]}
          rows={rows.map((item) => ({
            href: `/liquidaciones/${item.id}`,
            cells: [item.code ?? "—", item.agency ?? "—", isoDate(item.fecha), ESTADO_LIQUIDACION_LABEL[item.estado]],
          }))} />
        <Pager page={page} hasNext={hasNext} endMessage="No hay más registros." />
      </>}
      <Status error={error} />
    </>
  );
}
