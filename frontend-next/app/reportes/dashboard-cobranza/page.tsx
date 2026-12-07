"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Loading, Status } from "@/components/flows/Feedback";
import { ReportBars } from "@/components/flows/ReportBars";
import { useResource } from "@/components/flows/use-resource";
import { money, recordId } from "@/lib/flow-format";
import { collectionDashboard } from "@/lib/report-dashboard";
import { reporteDeudaPendiente, reporteDetallePorAgencia } from "@/lib/reportes";

const title = "Dashboard de cobranza";
const emptyEstimate = "No hay guías pendientes de liquidar.";
const pageSize = 20;
const load = () => Promise.all([reporteDeudaPendiente(), reporteDetallePorAgencia({})]);

export default function DashboardCobranzaPage() {
  const query = useSearchParams();
  const requestedPage = recordId(query.get("page")) || 1;
  const { data, error, loading } = useResource("collection-dashboard", load, "No se pudo cargar el dashboard.");
  const report = data && collectionDashboard(...data);
  const lastPage = report ? Math.max(1, Math.ceil(Math.max(report.months.length, report.agencies.length) / pageSize)) : 1;
  const page = Math.min(requestedPage, lastPage);
  const start = (page - 1) * pageSize;
  const end = start + pageSize;

  function href(nextPage: number) {
    const params = new URLSearchParams(query);
    params.set("page", String(nextPage));
    return `?${params}`;
  }

  return (
    <>
      <h1 className="workspace-title">{title}</h1>
      {loading && <Loading />}
      {report && (
        <>
          <div className="detail-facts report-kpis">
            {[
              { label: "Estimado 50% total", value: money(report.total) },
              { label: "Deuda por cobrar", value: money(report.pendingDebt) },
              { label: "Guías vencidas (30 días)", value: report.overdueCount },
              { label: "Estimado 50% guías vencidas", value: money(report.overdueEstimate) },
            ].map(({ label, value }) => (
              <div className="detail-fact" key={label}><span>{label}</span><strong>{value}</strong></div>
            ))}
          </div>
          <div className="report-panels">
            <section className="workspace-panel guide-form" aria-labelledby="estimate-month">
              <h2 id="estimate-month">Estimado 50% por mes</h2>
              {report.months.length ? (
                <ReportBars rows={report.months.slice(start, end)} vertical
                  maxValue={report.months.reduce((max, { value }) => Math.max(max, value), 0)} />
              ) : <p>{emptyEstimate}</p>}
            </section>
            <section className="workspace-panel guide-form" aria-labelledby="estimate-state">
              <h2 id="estimate-state">Estimado por estado de guía</h2>
              {report.states.length ? <ReportBars rows={report.states} percentOf={report.total} /> : <p>{emptyEstimate}</p>}
            </section>
            <section className="workspace-panel guide-form" aria-labelledby="estimate-agency">
              <h2 id="estimate-agency">Estimado por agencia</h2>
              {report.agencies.length ? (
                <div className="flow-table-wrap">
                  <table className="agency-table flow-table">
                    <thead><tr><th>Agencia</th><th>N° Guías</th><th>N° Productos</th><th>Monto estimado</th></tr></thead>
                    <tbody>
                      {report.agencies.slice(start, end).map(({ id, label, guides, products, value }) => (
                        <tr key={id}><td>{label}</td><td>{guides}</td><td>{products}</td><td>{money(value)}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : <p>{emptyEstimate}</p>}
            </section>
            <section className="workspace-panel guide-form" aria-labelledby="top-debtors">
              <h2 id="top-debtors">Top 10 agencias con más deuda</h2>
              {report.debtors.length ? <ReportBars rows={report.debtors} /> : <p>No hay deuda pendiente.</p>}
            </section>
          </div>
          <div className="agency-pager" role="navigation" aria-label="Paginación">
            {page > 1
              ? <Link className="button button-secondary" href={href(page - 1)} rel="prev" scroll={false}>Página anterior</Link>
              : <button className="button button-secondary" type="button" disabled>Página anterior</button>}
            <span>{page}</span>
            {page < lastPage
              ? <Link className="button button-secondary" href={href(page + 1)} rel="next" scroll={false}>Página siguiente</Link>
              : <button className="button button-secondary" type="button" disabled>Página siguiente</button>}
          </div>
        </>
      )}
      <Status error={error} />
    </>
  );
}
