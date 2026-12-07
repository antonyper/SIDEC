import { Status } from "@/components/flows/Feedback";
import { RegisterMeta, RegisterTable, SearchForm, paginate, registerQuery, type RegisterSearchParams } from "@/components/flows/Register";
import { Pager } from "@/components/flows/Pager";
import { readResource, serverGet } from "@/lib/server-api";
import { matchesQuery } from "@/lib/flow-format";
import { listarInventario } from "@/lib/inventario";
import { listarProductos } from "@/lib/productos";


export default async function InventarioPage({ searchParams }: { searchParams: Promise<RegisterSearchParams> }) {
  const { q, requestedPage } = registerQuery(await searchParams);
  const { data, error } = await readResource(() => Promise.all([listarInventario(serverGet), listarProductos({}, serverGet)]));
  const [inventory, products] = data ?? [[], []];
  const byId = new Map(products.map((product) => [product.id, product]));
  const matching = inventory.filter((item) => byId.has(item.producto_id) && matchesQuery(q, item.codigo, item.producto));
  const { rows, page, total, hasNext } = paginate(matching, requestedPage);

  return (
    <>
      <h1 className="workspace-title">Inventario</h1>
      <p className="workspace-intro">Consulta el stock disponible por producto.</p>
      <SearchForm id="inventory" className="agency-filters catalog-filters" q={q} />
      <RegisterMeta label="Inventario" total={total} page={page} />
      <RegisterTable label="Inventario" className="catalog-table inventory-table"
        columns={["Código", "Producto", "Categoría", "Estado", "En stock"]}
        rows={rows.map((item) => {
          const product = byId.get(item.producto_id);
          return { href: `/inventario/${item.producto_id}`, cells: [
            item.codigo, item.producto, product?.categoria ?? "—",
            product?.estado === "ACTIVO" ? "Activo" : "Inactivo", Number(item.stock),
          ] };
        })} />
      <Pager page={page} hasNext={hasNext} endMessage="No hay más registros." />
      <Status error={error} />
    </>
  );
}
