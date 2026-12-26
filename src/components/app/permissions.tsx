import { Fragment, useEffect, useState, type ReactNode } from "react"
import { useLocation } from "react-router-dom"
import { AccessContext, usePermissions } from "@/hooks/usePermissions"
import { getAccess, type Access, type Action } from "@/lib/access"
import { PageLoader } from "@/components/ui/loader"

export function PermissionsProvider({ children }: { children: ReactNode }) {
  const { key } = useLocation()
  const [failed, setFailed] = useState(false)
  const [access, setAccess] = useState<Access | null>(null)

  useEffect(() => {
    let latest = 0
    const refresh = async () => {
      const request = ++latest
      try {
        const next = await getAccess()
        if (!Array.isArray(next.disabledActions) || !("type" in next)) throw new Error()
        if (request === latest) {
          setFailed(false)
          setAccess(next)
        }
      } catch {
        if (request === latest) {
          setFailed(true)
          setAccess(null)
        }
      }
    }
    void refresh()
    window.addEventListener("focus", refresh)
    window.addEventListener("access-denied", refresh)
    return () => {
      latest++
      window.removeEventListener("focus", refresh)
      window.removeEventListener("access-denied", refresh)
    }
  }, [key])

  return <AccessContext.Provider value={access}>
    {failed && <p role="alert">دریافت دسترسی‌ها انجام نشد. <button className="underline" onClick={() => window.dispatchEvent(new Event("access-denied"))}>تلاش مجدد</button></p>}
    {children}
  </AccessContext.Provider>
}

export function ActionRoute({ action, children }: { action: Action; children: ReactNode }) {
  const { access, can } = usePermissions()
  const type = new URLSearchParams(useLocation().search).get("type")
  if (!access) return <PageLoader />
  const required = action === "users.manage" && type === "admin" ? "admins.manage" : action
  if (access.type !== "system" && (access.type !== "admin" || !can(required) ||
    (action === "users.manage" && type === "system"))) {
    return <p role="alert">شما اجازه دسترسی به این صفحه را ندارید</p>
  }
  return <Fragment key={required}>{children}</Fragment>
}
