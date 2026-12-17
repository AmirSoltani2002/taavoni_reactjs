import { useEffect, useState } from "react"
import { getTable } from "@/general"
import type { User } from "@/pages/users/columns"
import { PageLoader } from "@/components/ui/loader"

export default function AccessManagement() {
  const [isSystem, setIsSystem] = useState<boolean | null>(null)

  useEffect(() => {
    getTable('users/profile', (user: User) => {
      setIsSystem(user?.type === 'system')
    }, false)
  }, [])

  if (isSystem === null) return <PageLoader />
  if (!isSystem) return <p role="alert">شما اجازه دسترسی به این صفحه را ندارید</p>

  return <h1>مدیریت دسترسی‌ها</h1>
}
