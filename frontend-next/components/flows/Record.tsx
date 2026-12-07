import Link from "next/link";
import type { ReactNode } from "react";
import { Pager } from "./Pager";
import { RegisterMeta } from "./Register";

export function Fact({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return <div className={wide ? "detail-fact detail-fact-wide" : "detail-fact"}><span>{label}</span><strong>{children}</strong></div>;
}

export function FlowRecord({ title, kind, code, back, date, status, notes, agency, actions, summary, related,
  entries, table, page, total, hasNext, feedback }: {
  title: string; kind: string; code: string; back: string; date: string; status: string; notes?: string | null; agency: string;
  actions: ReactNode; summary?: ReactNode; related?: ReactNode; entries?: ReactNode; table?: ReactNode;
  page: number; total: number; hasNext: boolean; feedback: ReactNode;
}) {
  return (
    <>
      <div className="detail-actions">
        <Link className="button button-secondary record-back" href={back}>Volver a la lista</Link>
        {actions}
      </div>
      <h1 className="workspace-title">{title}</h1>
      <div className="detail-kicker"><p>{kind}</p><p>{code}</p></div>
      <section className="detail-panel">
        <div className="detail-facts">
          <Fact label="Fecha">{date}</Fact>
          <Fact label="Estado">{status}</Fact>
          <Fact label="Observación" wide>{notes || "—"}</Fact>
          <strong>{agency}</strong>
        </div>
        <div>{summary}</div>
        <div>{related}</div>
      </section>
      <section className="detail-related">
        <h2>Líneas del registro</h2>
        <div></div>
        <RegisterMeta label="Líneas del registro" total={total} page={page} />
        <ul className="record-entries" aria-label="Entradas del registro">{entries}</ul>
        {table}
        <ul className="record-entries"></ul>
        <Pager page={page} hasNext={hasNext} endMessage="No hay más entradas." />
      </section>
      {feedback}
    </>
  );
}
