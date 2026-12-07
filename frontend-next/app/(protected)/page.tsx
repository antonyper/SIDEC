import Link from "next/link";
import { verifySession } from "@/lib/session";
import { Status } from "@/components/flows/Feedback";
import { readResource, serverGet } from "@/lib/server-api";
import { listarAgencias } from "@/lib/agencias";
import { listarCobranzas } from "@/lib/cobranzas";
import { money } from "@/lib/flow-format";
import { listarGuias } from "@/lib/guias";

const flow = [
  { title: "Guías", description: "Consulta las entregas y su estado.", link: "Ver guías", href: "/guias" },
  { title: "Liquidaciones", description: "Revisa las ventas y devoluciones.", link: "Ver liquidaciones", href: "/liquidaciones" },
  { title: "Cobranzas", description: "Registra pagos contra los saldos pendientes.", link: "Gestionar cobranzas", href: "/cobranzas" },
];
const records = [
  { title: "Agencias", description: "Contactos y asignaciones", link: "Gestionar agencias", href: "/agencias" },
  { title: "Productos", description: "Catálogo y precios", link: "Gestionar productos", href: "/productos" },
  { title: "Inventario", description: "Stock disponible", link: "Consultar inventario", href: "/inventario" },
];

async function loadSummary() {
  const [agencies, guides, collections] = await Promise.all([listarAgencias({}, serverGet), listarGuias(serverGet), listarCobranzas(serverGet)]);
  const pending = collections.filter(({ estado }) => estado === "PENDIENTE");
  const cents = pending.reduce((total, item) => total + Math.round(Number(item.monto_pendiente) * 100), 0);
  return { agencies: agencies.length, guides: guides.length, collections: collections.length, pending: pending.length, balance: cents / 100 };
}

export default async function Home() {
  const { rol } = await verifySession();
  const { data, error } = await readResource(loadSummary, "No se pudo cargar el dashboard.");

  return (
    <>
      <div className="dashboard-intro">
        <h1 className="workspace-title">Centro de distribución</h1>
        <p className="workspace-intro">Tus despachos, liquidaciones y cobranzas en un solo lugar.</p>
      </div>
      <section className="dashboard-board">
        <div className="dashboard-balance">
          <h2>Saldo por cobrar</h2>
          <output className="dashboard-balance-value">{data ? money(data.balance) : "—"}</output>
          <div className="dashboard-pending"><span>Cobranzas pendientes de pago</span><strong>{data?.pending ?? "—"}</strong></div>
          <Link className="dashboard-primary-action" href="/cobranzas">Revisar cobranzas</Link>
        </div>
        <div className="dashboard-snapshot">
          <h2>En toda tu red</h2>
          <div className="dashboard-snapshot-row"><p>Agencias</p><strong>{data?.agencies ?? "—"}</strong></div>
          <div className="dashboard-snapshot-row"><p>Guías</p><strong>{data?.guides ?? "—"}</strong></div>
          <div className="dashboard-snapshot-row"><p>Cobranzas</p><strong>{data?.collections ?? "—"}</strong></div>
        </div>
      </section>
      <section className="dashboard-section">
        <div className="dashboard-section-heading"><h2>Sigue las operaciones</h2><p>De la entrega al pago</p></div>
        <div className="dashboard-flow">
          {flow.map(({ title, description, link, href }, index) => (
            <div className="dashboard-step" key={href}>
              <span className="dashboard-step-number">0{index + 1}</span>
              <h2>{title}</h2><p>{description}</p><Link className="dashboard-link" href={href}>{link}</Link>
            </div>
          ))}
        </div>
      </section>
      <section className="dashboard-section dashboard-records">
        <h2>Mantén los registros al día</h2>
        <div className="dashboard-record-grid">
          {records.map(({ title, description, link, href }) => (
            <div className="dashboard-record" key={href}>
              <h2>{title}</h2><p>{description}</p><Link className="dashboard-link" href={href}>{link}</Link>
            </div>
          ))}
          {rol === "ADMIN" && <div><Link className="dashboard-link" href="/usuarios">Gestionar usuarios</Link></div>}
        </div>
      </section>
      <Status error={error} />
    </>
  );
}
