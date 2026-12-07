import Link from "next/link";
import { Status } from "@/components/flows/Feedback";
import { RegisterMeta, RegisterTable, SearchForm, paginate, registerQuery, type RegisterSearchParams } from "@/components/flows/Register";
import { Pager } from "@/components/flows/Pager";
import { readResource, serverGet } from "@/lib/server-api";
import { listarAgencias } from "@/lib/agencias";
import { isoDate, matchesQuery, newestFirst } from "@/lib/flow-format";
import { ESTADO_GUIA_LABEL, listarGuias } from "@/lib/guias";

const options = Object.entries(ESTADO_GUIA_LABEL).map(([value, label]) => [value, value === "ANULADA" ? "Anulado" : label] as const);

export default async function GuiasPage({ searchParams }: { searchParams: Promise<RegisterSearchParams> }) {
  const { q, status, requestedPage } = registerQuery(await searchParams);
  const { data, error } = await readResource(() => Promise.all([listarGuias(serverGet), listarAgencias({}, serverGet)]));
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
      <RegisterMeta label="Guías" total={total} page={page} />
      <RegisterTable label="Guías" className="catalog-table" columns={["Guía", "Agencia", "Fecha", "Estado"]}
        rows={rows.map((guide) => ({
          href: `/guias/${guide.id}`,
          cells: [guide.numero_guia, names.get(guide.agencia_id) ?? "—", isoDate(guide.fecha), ESTADO_GUIA_LABEL[guide.estado]],
        }))} />
      <Pager page={page} hasNext={hasNext} endMessage="No hay más registros." />
      <Status error={error} />
    </>
  );
}
