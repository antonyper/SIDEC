import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { errorMessage } from "@/lib/flow-format";
import { Fact } from "./Record";
import { Status } from "./Feedback";

export function ConfirmRecord({ title, description, status, label, back, destination = back, danger, save, fallback }: {
  title: string; description: string; status: string; label: string; back: string; destination?: string;
  danger?: boolean; save: () => Promise<unknown>; fallback?: string;
}) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError("");
    try {
      await save();
      router.replace(destination);
    } catch (error) {
      setError(errorMessage(error, fallback));
      setPending(false);
    }
  }
  return (
    <>
      <h1 className="workspace-title">{title}</h1>
      <p className="workspace-intro">{description}</p>
      <form className="detail-panel" onSubmit={submit}>
        <Fact label="Estado actual">{status}</Fact>
        <div className="detail-actions">
          <div><button className={danger ? "button button-danger" : "button"} type="submit" disabled={pending}>{label}</button></div>
          <div><Link className="button button-secondary" href={back}>Cancelar</Link></div>
        </div>
        <Status error={error} />
      </form>
    </>
  );
}
