"use client";

import { Suspense, useEffect } from "react";
import { usePathname } from "next/navigation";
import { useAuth } from "@/components/auth/AuthContext";
import Sidebar from "./Sidebar";
import { matchesPath, NAV_ITEMS } from "./nav-items";

function workspacePage(path: string) {
  if (path === "/") return { title: "Resumen", main: "dashboard-main" };
  if (path === "/reportes/dashboard-cobranza") return { title: "Dashboard de cobranza", main: "guide-main" };
  if (path === "/guias/nueva") return { title: "Nueva guía", context: "Guías", main: "guide-main" };
  if (path === "/liquidaciones/nueva") return { title: "Nueva liquidación", main: "guide-main", highlightNav: false };
  if (/^\/guias\/[^/]+\/editar$/.test(path)) return { title: "Editar guía", main: "guide-main", highlightNav: false };
  if (/^\/(guias|liquidaciones)\/[^/]+\/(anular|reactivar)$/.test(path)) {
    return { title: "Confirmar cambio", main: "detail-main", highlightNav: false };
  }
  if (/^\/inventario\/[^/]+\/movimientos\//.test(path)) {
    return { title: "Movimiento manual", context: "Inventario", main: "agency-main" };
  }
  if (/^\/(guias|inventario|liquidaciones)\/[^/]+$/.test(path) && path !== "/liquidaciones/por-agencia") {
    return { title: "Detalle del registro", main: "detail-main", highlightNav: false };
  }
  if (path === "/productos/nuevo" || /^\/productos\/[^/]+\/editar$/.test(path)) {
    return { title: path.endsWith("/nuevo") ? "Nuevo producto" : "Editar producto", main: "agency-main" };
  }
  if (/^\/productos\/[^/]+\/(estado|eliminar)$/.test(path)) {
    return { title: "Confirmar cambio de producto", main: "detail-main" };
  }
  if (/^\/productos\/[^/]+/.test(path)) return { title: "Producto", main: "detail-main" };
  if (/^\/cobranzas\/[^/]+\/pago$/.test(path)) return { title: "Registrar pago", main: "detail-main" };
  if (/^\/cobranzas\/[^/]+$/.test(path)) return { title: "Cobranza", main: "detail-main" };
  const title = NAV_ITEMS.find((item) => matchesPath(path, item.activePath ?? item.href))?.label;
  if (["/cobranzas", "/guias", "/inventario", "/liquidaciones", "/productos"].includes(path)) {
    return { title, main: "agency-main" };
  }
  if (path === "/usuarios") return { title: "Usuarios", context: "Administración", main: "legacy-main" };
  return { title, main: "legacy-main" };
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  const { usuario, cargando } = useAuth();
  const pathname = usePathname();
  const { title, context = "Área de trabajo", main, highlightNav = true } = workspacePage(pathname);
  useEffect(() => {
    const pageTitle = pathname === "/login" ? "Iniciar sesión" : title;
    if (pageTitle) document.title = `${pageTitle} · SIDEC`;
  }, [pathname, title]);

  if (pathname === "/login" || pathname === "/logout") return children;
  if (cargando || !usuario) return <div className="auth-loading"><p>Cargando…</p></div>;

  return (
    <div className="workspace">
      <Sidebar pathname={pathname} highlightNav={highlightNav} />
      <div className="workspace-topbar"><span>SIDEC / {context}</span><strong>{title}</strong></div>
      <main className={main === "legacy-main" ? main : `workspace-main ${main}`}>
        <Suspense fallback={<p role="status">Cargando…</p>}>{children}</Suspense>
      </main>
    </div>
  );
}
