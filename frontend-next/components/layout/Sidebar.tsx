import { Fragment } from "react";
import type { Usuario } from "@/lib/auth";
import { WorkspaceLink } from "./WorkspaceRoute";
import { NAV_ITEMS } from "./nav-items";

export default function Sidebar({ usuario }: { usuario: Pick<Usuario, "nombre" | "rol"> }) {
  return (
    <header className="workspace-header">
      <div className="workspace-brand">
        <span className="workspace-mark">SD</span>
        <div className="workspace-brand-copy">
          <strong>SIDEC</strong>
          <span>Distribución y consignación</span>
        </div>
      </div>
      <div className="workspace-menu">
        <nav className="workspace-links" aria-label="Navegación principal">
          {NAV_ITEMS.filter((item) => !item.admin || usuario.rol === "ADMIN").map((item) => {
            const link = <WorkspaceLink href={item.href} activePath={item.activePath}>{item.label}</WorkspaceLink>;
            return item.admin
              ? <div key={item.href} className="nav-report-links">{link}</div>
              : <Fragment key={item.href}>{link}</Fragment>;
          })}
          <div className="workspace-account">
            <strong>{usuario.nombre}</strong>
            <span>{usuario.rol === "ADMIN" ? "Administrador" : "Operador"}</span>
          </div>
          <form action="/logout" method="post">
            <button className="nav-action nav-logout" type="submit">Cerrar sesión</button>
          </form>
        </nav>
      </div>
    </header>
  );
}
