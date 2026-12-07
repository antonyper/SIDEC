import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/session-cookie";

export function proxy(request: NextRequest) {
  const login = request.nextUrl.pathname === "/login";
  const hasSession = Boolean(request.cookies.get(SESSION_COOKIE)?.value);
  if (login === hasSession) {
    const destination = request.nextUrl.clone();
    destination.pathname = login ? "/" : "/login";
    destination.search = "";
    return NextResponse.redirect(destination, 303);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api(?:/|$)|logout(?:/|$)|_next/|.*\\.[^/]+$).*)"],
};
