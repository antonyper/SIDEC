import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { decimal, decimalAmount, errorMessage } from "@/lib/flow-format";
import { actualizarProducto, crearProducto, type Producto } from "@/lib/productos";
import { Status } from "./Feedback";

export function ProductForm({ product }: { product?: Producto }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const back = product ? `/productos/${product.id}` : "/productos";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const form = new FormData(event.currentTarget);
    const nombre = String(form.get("name") ?? "").trim();
    const categoria = String(form.get("category") ?? "").trim();
    const price = String(form.get("price") ?? "").trim();
    if (!nombre) {
      setError("El nombre es obligatorio.");
      return;
    }
    if (!decimalAmount.test(price)) {
      setError("Introduce un precio válido con dos decimales.");
      return;
    }
    setError("");
    setSaving(true);
    try {
      const data = { nombre, categoria, precio: decimal(price) };
      const saved = product ? await actualizarProducto(product.id, data) : await crearProducto(data);
      router.push(`/productos/${saved.id}`);
    } catch (error) {
      setError(errorMessage(error, "No se pudo guardar el producto."));
      setSaving(false);
    }
  }

  return (
    <>
      <h1 className="workspace-title">{product ? "Editar producto" : "Nuevo producto"}</h1>
      <p className="workspace-intro">{product ? "Actualiza los datos del producto." : "Introduce los datos del producto."}</p>
      <form className="workspace-panel agency-form" noValidate onSubmit={submit}>
        <h2 className="agency-form-heading">Detalle de producto</h2>
        <div className="agency-field agency-field-wide">
          <label htmlFor="product-form-name">Nombre del producto</label>
          <input id="product-form-name" name="name" autoComplete="off" maxLength={100} defaultValue={product?.nombre} required />
        </div>
        <div className="agency-field">
          <label htmlFor="product-form-category">Categoría</label>
          <input id="product-form-category" name="category" autoComplete="off" maxLength={50} defaultValue={product?.categoria ?? ""} />
        </div>
        <div className="agency-field">
          <label htmlFor="product-form-price">Precio</label>
          <input id="product-form-price" name="price" inputMode="decimal" autoComplete="off" maxLength={11} required
            defaultValue={product?.precio == null ? "" : Number(product.precio).toFixed(2)} />
        </div>
        <div className="controls agency-form-actions">
          <button className="button" type="submit" disabled={saving}>Guardar producto</button>
          <Link className="button button-secondary" href={back}>Cancelar</Link>
        </div>
        <div className="agency-form-status"><Status error={error} /></div>
      </form>
    </>
  );
}
