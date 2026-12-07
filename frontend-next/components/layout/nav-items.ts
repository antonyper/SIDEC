export const NAV_ITEMS = [
  { href: "/", label: "Resumen", admin: false },
  { href: "/agencias", label: "Agencias", admin: false },
  { href: "/cobranzas", label: "Cobranzas", admin: false },
  { href: "/productos", label: "Productos", admin: false },
  { href: "/guias", label: "Guías", admin: false },
  { href: "/liquidaciones", label: "Liquidaciones", admin: false },
  { href: "/inventario", label: "Inventario", admin: false },
  { href: "/reportes/dashboard-cobranza", activePath: "/reportes", label: "Reportes", admin: true },
];

export function matchesPath(path: string, route: string) {
  return path === route || (route !== "/" && path.startsWith(route + "/"));
}
