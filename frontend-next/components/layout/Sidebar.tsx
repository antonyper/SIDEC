import Link from "next/link";
import { Fragment } from "react";
import { useAuth } from "@/components/auth/AuthContext";
import { matchesPath, NAV_ITEMS } from "./nav-items";

export default function Sidebar({ pathname, highlightNav }: { pathname: string; highlightNav: boolean }) {
  const { usuario, logout } = useAuth();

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
          {NAV_ITEMS.filter((item) => !item.admin || usuario?.rol === "ADMIN").map((item) => {
            const active = highlightNav && matchesPath(pathname, item.activePath ?? item.href);
            const link = (
              <Link href={item.href} className={active ? "nav-action nav-active" : "nav-action"}
                aria-current={active ? "page" : undefined}>{item.label}</Link>
            );
            return item.admin
              ? <div key={item.href} className="nav-report-links">{link}</div>
              : <Fragment key={item.href}>{link}</Fragment>;
          })}
          <div className="workspace-account">
            <strong>{usuario?.nombre}</strong>
            <span>{usuario?.rol === "ADMIN" ? "Administrador" : "Operador"}</span>
          </div>
          <form onSubmit={(event) => { event.preventDefault(); logout(); }}>
            <button className="nav-action nav-logout" type="submit">Cerrar sesión</button>
          </form>
        </nav>
      </div>
    </header>
  );
}
