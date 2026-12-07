"use client";

import { Loading, Status } from "@/components/flows/Feedback";
import { Pager, RegisterMeta, RegisterTable, SearchForm, paginate, useRegisterQuery } from "@/components/flows/Register";
import { useResource } from "@/components/flows/use-resource";
import { matchesQuery } from "@/lib/flow-format";
import { listarInventario } from "@/lib/inventario";
import { listarProductos } from "@/lib/productos";

const load = () => Promise.all([listarInventario(), listarProductos()]);

export default function InventarioPage() {
  const { q, requestedPage } = useRegisterQuery();
  const { data, error, loading } = useResource("inventory", load);
  const [inventory, products] = data ?? [[], []];
  const byId = new Map(products.map((product) => [product.id, product]));
  const matching = inventory.filter((item) => byId.has(item.producto_id) && matchesQuery(q, item.codigo, item.producto));
  const { rows, page, total, hasNext } = paginate(matching, requestedPage);

  return (
    <>
      <h1 className="workspace-title">Inventario</h1>
      <p className="workspace-intro">Consulta el stock disponible por producto.</p>
      <SearchForm id="inventory" className="agency-filters catalog-filters" q={q} />
      {loading ? <Loading /> : <>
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
      </>}
      <Status error={error} />
    </>
  );
}
