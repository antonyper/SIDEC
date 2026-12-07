"use client";

import { useState, type FormEvent } from "react";
import { useAuth } from "@/components/auth/AuthContext";

export default function LoginPage() {
  const { login, cargando } = useAuth();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const fields = new FormData(event.currentTarget);
    const username = String(fields.get("username") ?? "").trim();
    const password = String(fields.get("password") ?? "");
    if (!username || !password) {
      setError("Introduce usuario y contraseña.");
      return;
    }
    setError("");
    setPending(true);
    try {
      await login(username, password);
    } catch {
      setError("No se pudo iniciar sesión. Revisa tus credenciales.");
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="login-page">
      <section className="login-shell">
        <div className="login-story">
          <div className="login-brand">
            <span className="login-brand-mark">SD</span>
            <div className="login-brand-copy"><span>SIDEC</span><span>Distribución y consignación</span></div>
          </div>
          <div className="login-story-body">
            <h2>Cada entrega, bajo control.</h2>
            <p>Lleva las publicaciones del almacén a cada agencia y completa el ciclo con devoluciones y cobranzas.</p>
            <div className="login-flow">
              <p className="login-flow-step">Despacho · Guías y stock</p>
              <p className="login-flow-step">Liquidación · Ventas y devoluciones</p>
              <p className="login-flow-step">Cobranza · Pagos y saldos</p>
            </div>
          </div>
          <p className="login-story-footer">Un registro claro para cada agencia.</p>
        </div>
        <section className="login-form-panel">
          <div className="login-form-inner">
            <h1 className="login-title">Bienvenido de nuevo</h1>
            <p className="login-intro">Inicia sesión en tu espacio de SIDEC.</p>
            <form className="login-form" method="post" noValidate onSubmit={submit}>
              <label htmlFor="login-username">Usuario</label>
              <input id="login-username" name="username" autoComplete="username" maxLength={50} required />
              <label htmlFor="login-password">Contraseña</label>
              <input id="login-password" name="password" type="password" autoComplete="current-password" maxLength={128} required />
              <button className="login-submit" type="submit" disabled={pending || cargando} aria-busy={pending}>
                {pending ? "Iniciando sesión…" : "Iniciar sesión"}
              </button>
            </form>
            <div className="login-status" aria-live="polite">
              {error && <p className="login-status-error" role="alert">{error}</p>}
            </div>
            <p className="login-access-note">Solo para personal autorizado de SIDEC.</p>
          </div>
        </section>
      </section>
    </main>
  );
}
