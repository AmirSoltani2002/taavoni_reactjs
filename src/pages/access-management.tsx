import { useEffect, useState } from "react"
import { toast } from "sonner"
import { getTable } from "@/general"
import type { User } from "@/pages/users/columns"
import { PageLoader } from "@/components/ui/loader"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { getAdmins, getSettings, saveSettings, type Action, type Admin, type Settings } from "@/lib/access"

export default function AccessManagement() {
  const [isSystem, setIsSystem] = useState<boolean | null>(null)
  const [admins, setAdmins] = useState<Admin[]>([])
  const [id, setId] = useState("")
  const [settings, setSettings] = useState<Settings>()
  const [disabled, setDisabled] = useState<Action[]>([])
  const [error, setError] = useState("")
  const [saving, setSaving] = useState(false)
  const dirty = settings?.actions.some(({ key }) =>
    disabled.includes(key) !== settings.disabledActions.includes(key))

  useEffect(() => {
    let active = true
    getTable("users/profile", (user: User) => {
      if (!active) return
      setIsSystem(user?.type === "system")
      if (user?.type === "system") {
        getAdmins().then(list => {
          if (active) setAdmins(list)
        }).catch(() => {
          if (active) setError("دریافت فهرست ادمین‌ها انجام نشد.")
        })
      }
    }, false)
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!id) return
    let active = true
    getSettings(id).then(result => {
      if (!active) return
      setSettings(result)
      setDisabled(result.disabledActions)
    }).catch(() => {
      if (active) setError("دریافت دسترسی‌های ادمین انجام نشد.")
    })
    return () => { active = false }
  }, [id])

  const select = (next: string) => {
    if (next === id || (dirty && !window.confirm("تغییرات ذخیره نشده‌اند. از آن‌ها صرف‌نظر می‌کنید؟"))) return
    setError("")
    setSettings(undefined)
    setId(next)
  }

  const save = async () => {
    if (!settings || !dirty || saving) return
    setSaving(true)
    setError("")
    try {
      const saved = await saveSettings(id, disabled)
      setSettings({ ...settings, disabledActions: saved.disabledActions })
      setDisabled(saved.disabledActions)
      toast.success("تغییرات دسترسی‌ها ذخیره شد.")
    } catch {
      setError("تغییرات ذخیره نشد. دوباره تلاش کنید.")
    } finally {
      setSaving(false)
    }
  }

  if (isSystem === null) return <PageLoader />
  if (!isSystem) return <p role="alert">شما اجازه دسترسی به این صفحه را ندارید</p>

  const actions = settings?.actions ?? []
  return (
    <div dir="rtl" className="mx-auto max-w-4xl space-y-6 px-4 py-10">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold">مدیریت دسترسی‌ها</h1>
        <p className="text-muted-foreground">برای تعیین دسترسی‌ها، یک ادمین را انتخاب کنید. تغییرات پس از ذخیره اعمال می‌شوند.</p>
      </header>
      <div className="space-y-2">
        <Label htmlFor="admin">انتخاب ادمین</Label>
        <Select dir="rtl" value={id} onValueChange={select} disabled={saving}>
          <SelectTrigger id="admin" className="w-full sm:max-w-sm">
            <SelectValue placeholder="ادمین مورد نظر را انتخاب کنید" />
          </SelectTrigger>
          <SelectContent>
            {admins.map(admin => <SelectItem key={admin.id} value={String(admin.id)}>
              {admin.name} {admin.lastName}
            </SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      {id && !settings && !error && <p role="status">در حال دریافت دسترسی‌ها…</p>}
      {Array.from(new Set(actions.map(action => action.group))).map(group => (
        <section key={group} className="divide-y rounded-xl border bg-card">
          <h2 className="bg-muted/50 px-5 py-3 font-bold">{group}</h2>
          {actions.filter(action => action.group === group).map(action => (
            <div key={action.key} className="flex items-center justify-between gap-5 p-5">
              <div className="space-y-1">
                <Label htmlFor={action.key} className="font-semibold">{action.title}</Label>
                <p id={action.key + "-description"} className="text-sm leading-6 text-muted-foreground">{action.description}</p>
              </div>
              <Switch dir="ltr" id={action.key} aria-describedby={action.key + "-description"}
                className="data-[state=checked]:bg-green-600 data-[state=unchecked]:bg-red-600 dark:data-[state=unchecked]:bg-red-600"
                disabled={saving} checked={!disabled.includes(action.key)}
                onCheckedChange={enabled => setDisabled(previous => enabled
                  ? previous.filter(key => key !== action.key) : [...previous, action.key])} />
            </div>
          ))}
        </section>
      ))}
      {error && <p role="alert" className="text-destructive">{error}</p>}
      <Button disabled={!dirty || saving} onClick={save}>ذخیره تغییرات</Button>
    </div>
  )
}
