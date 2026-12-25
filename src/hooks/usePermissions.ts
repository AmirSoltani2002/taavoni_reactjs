import { createContext, useContext } from "react"
import type { Access, Action } from "@/lib/access"

export const AccessContext = createContext<Access | null | undefined>(undefined)

// Individual restrictions supplement the existing role and ownership checks.
export function usePermissions() {
  const access = useContext(AccessContext)
  const can = (key: Action) => access !== null &&
    (access?.type !== "admin" || !access.disabledActions.includes(key))
  const isAdmin = access?.type === "admin"
  const canEditUser = (type?: string | null) =>
    !(isAdmin && type === "system") && can(type === "admin" ? "admins.manage" : "users.manage")
  return { can, canEditUser, isAdmin, access }
}
