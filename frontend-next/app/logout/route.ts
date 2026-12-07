import { clearSession } from "@/lib/session";

async function logout() {
  await clearSession();
  return new Response(null, { status: 303, headers: { Location: "/login" } });
}

export { logout as GET, logout as POST };
