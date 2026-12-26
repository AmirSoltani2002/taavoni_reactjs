import { api_base_url } from "@/config"

export type Action =
  | "users.manage"
  | "admins.manage"
  | "users.approve"
  | "users.resetPassword"
  | "users.delete"
  | "documents.manage"
  | "documents.verify"
  | "payments.manage"
  | "payments.approve"
  | "payments.delete"
  | "projects.manage"
  | "projects.delete"
  | "presales.manage"
  | "presales.delete"
  | "units.assign"

export type Access = { type: string | null; disabledActions: Action[] }
export type Admin = { id: number; name: string; lastName: string }
export type Settings = {
  actions: { key: Action; title: string; description: string; group: string }[]
  disabledActions: Action[]
}

export function refreshOnDenied(response: Response) {
  if (response.status === 403) window.dispatchEvent(new Event("access-denied"))
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(api_base_url + "/access-management/" + path, {
    credentials: "include", ...init,
  })
  if (!response.ok) throw new Error("درخواست مدیریت دسترسی‌ها انجام نشد")
  return response.json()
}

export const getAccess = () => request<Access>("me")
export const getAdmins = () => request<Admin[]>("admins")
export const getSettings = (id: string) => request<Settings>("admins/" + id)
export const saveSettings = (id: string, disabledActions: Action[]) =>
  request<Pick<Settings, "disabledActions">>("admins/" + id, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ disabledActions }),
  })
