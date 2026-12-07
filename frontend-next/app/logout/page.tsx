"use client";

import { useEffect } from "react";
import { useAuth } from "@/components/auth/AuthContext";

export default function LogoutPage() {
  const { logout } = useAuth();
  useEffect(() => { logout(); }, [logout]);
  return null;
}
