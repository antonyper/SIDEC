"use client";

import Link from "next/link";
import { Loading, Status } from "@/components/flows/Feedback";
import { Pager, RegisterMeta, RegisterTable, SearchForm, paginate, useRegisterQuery } from "@/components/flows/Register";
import { useResource } from "@/components/flows/use-resource";
import { listarAgencias } from "@/lib/agencias";
import { isoDate, matchesQuery, newestFirst } from "@/lib/flow-format";
import { ESTADO_GUIA_LABEL, listarGuias } from "@/lib/guias";

const options = Object.entries(ESTADO_GUIA_LABEL).map(([value, label]) => [value, value === "ANULADA" ? "Anulado" : label] as const);
const load = () => Promise.all([listarGuias(), listarAgencias()]);

export default function GuiasPage() {
  const { q, status, requestedPage } = useRegisterQuery();
  const { data, error, loading } = useResource("guides", load);
  const [guides, agencies] = data ?? [[], []];
  const names = new Map(agencies.map(({ id, nombre }) => [id, nombre]));
  const activeStatus = options.some(([value]) => value === status) ? status : "";
  const matching = guides.filter((guide) => (!activeStatus || guide.estado === activeStatus) &&
    matchesQuery(q, guide.numero_guia, names.get(guide.agencia_id))).sort(newestFirst);
  const { rows, total, page, hasNext } = paginate(matching, requestedPage);

  return (
    <>
      <h1 className="workspace-title">Guías</h1>
      <p className="workspace-intro">Revisa las entregas y el estado de las guías.</p>
      <Link className="button guide-new" href="/guias/nueva">+ Nueva guía</Link>
      <SearchForm id="guides" className="agency-filters guide-filters" q={q} status={activeStatus} options={options} />
      {loading ? <Loading /> : <>
        <RegisterMeta label="Guías" total={total} page={page} />
        <RegisterTable label="Guías" className="catalog-table" columns={["Guía", "Agencia", "Fecha", "Estado"]}
          rows={rows.map((guide) => ({
            href: `/guias/${guide.id}`,
            cells: [guide.numero_guia, names.get(guide.agencia_id) ?? "—", isoDate(guide.fecha), ESTADO_GUIA_LABEL[guide.estado]],
          }))} />
        <Pager page={page} hasNext={hasNext} endMessage="No hay más registros." />
      </>}
      <Status error={error} />
    </>
  );
}
