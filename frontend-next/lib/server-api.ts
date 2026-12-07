import "server-only";

import { redirect } from "next/navigation";
import { backendFetch } from "./backend";
import { errorMessage } from "./flow-format";
import { ApiError, parseResponse } from "./http";
import { sessionToken } from "./session";

export async function serverGet<T>(path: string): Promise<T> {
  const token = await sessionToken();
  if (!token) throw new ApiError("No autenticado.", 401);
  return parseResponse<T>(await backendFetch(path, {}, token));
}

export async function readResource<T>(load: () => Promise<T>, fallback?: string) {
  try {
    return { data: await load(), error: undefined };
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) redirect("/logout");
    return { data: undefined, error: errorMessage(error, fallback) };
  }
}
