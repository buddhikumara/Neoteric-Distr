import { createContext, useContext } from "react";
import type { SessionUser } from "@/lib/permissions";
export const AuthContext = createContext<SessionUser | null>(null);
export function useAuth() {
  const user = useContext(AuthContext);
  if (!user) throw new Error("Sign in required");
  return user;
}
