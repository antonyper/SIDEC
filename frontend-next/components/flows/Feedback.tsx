import Link from "next/link";

export function Status({ error }: { error?: string }) {
  return (
    <div className="status" aria-live="polite">
      {error && <p className="guide-error" role="alert">{error}</p>}
    </div>
  );
}

export function Loading() {
  return <p role="status">Cargando…</p>;
}

export function ResourceError({ title, back, error }: { title: string; back: string; error?: string }) {
  return (
    <>
      <h1 className="workspace-title">{title}</h1>
      <Status error={error} />
      <Link className="button button-secondary" href={back}>Volver</Link>
    </>
  );
}
