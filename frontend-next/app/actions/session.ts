"use server";

import { redirect, RedirectType } from "next/navigation";
import { backendFetch } from "@/lib/backend";
import { createSession } from "@/lib/session";

export async function signIn(_previousError: string, form: FormData) {
  const username = String(form.get("username") ?? "").trim();
  const password = String(form.get("password") ?? "");
  if (!username || !password) return "Introduce usuario y contraseña.";

  try {
    const response = await backendFetch("/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password }),
    });
    if (response.status === 401) return "Usuario o contraseña incorrectos.";
    if (!response.ok) return "No se pudo iniciar sesión. Revisa tus credenciales.";
    const { access_token } = await response.json() as { access_token: string };
    await createSession(access_token);
  } catch {
    return "No se pudo iniciar sesión. Revisa tus credenciales.";
  }

  redirect("/", RedirectType.replace);
}
