export const ADMIN_PATHS = ['/usuarios', '/reportes', /^\/inventario\/[^/]+\/movimientos\/(?:nuevo|[^/]+\/editar)\/?$/] as const;

// TODO: Revisit the language switch when the comparison parity matrix is settled.
export const navItems = [
  { href: '/', label: 'Resumen' },
  { href: '/agencias', label: 'Agencias' },
  { href: '/cobranzas', label: 'Cobranzas' },
  { href: '/productos', label: 'Productos' },
  { href: '/guias', label: 'Guías' },
  { href: '/liquidaciones', label: 'Liquidaciones' },
  { href: '/inventario', label: 'Inventario' },
  { href: '/usuarios', label: 'Usuarios' },
  { href: '/reportes', label: 'Reportes' },
] as const;

export function matchesPath(pathname: string, prefix: string): boolean {
  return pathname === prefix || (prefix !== '/' && pathname.startsWith(prefix + '/'));
}

export function isAdminPath(pathname: string): boolean {
  return ADMIN_PATHS.some((prefix) => typeof prefix === 'string' ? matchesPath(pathname, prefix) : prefix.test(pathname));
}
