import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { api_base_url } from '@/config'
import AccessManagement from '@/pages/access-management'
import UsersList from '@/pages/users/userList'
import PresellingTransactionCreate from '@/pages/transactions/preselling-create'
import { ActionRoute, PermissionsProvider } from '@/components/app/permissions'
import { AccessContext } from '@/hooks/usePermissions'
import { server } from './mocks/server'

const base = api_base_url + '/access-management'
const admin = { id: 1, type: 'admin' as const }
const title = 'تأیید رسیدهای پرداخت'
const description = 'تأیید یا لغو تأیید رسیدهای پیش‌فروش و ساخت'
const actions = [{ key: 'payments.approve', title, description, group: 'مدیریت مالی' }]

function settings() {
  server.use(
    http.get(api_base_url + '/users/profile', () => HttpResponse.json({ type: 'system' })),
    http.get(base + '/admins', () => HttpResponse.json([{ id: 7, name: 'مریم', lastName: 'احمدی' }])),
    http.get(base + '/admins/7', () => HttpResponse.json({ actions, disabledActions: [] })),
  )
  render(<AccessManagement />)
  return userEvent.setup()
}

describe('Admin actions', () => {
  it('shows only the full name in the list and selection while loading permissions by ID', async () => {
    const user = settings()
    const selector = await screen.findByRole('combobox')
    await user.click(selector)
    await user.click(await screen.findByRole('option', { name: 'مریم احمدی' }))
    expect(selector).toHaveTextContent(/^مریم احمدی$/)
    const toggle = await screen.findByRole('switch', { name: title })
    expect(toggle).toBeChecked()
    toggle.focus()
    await user.keyboard(' ')
    expect(toggle).not.toBeChecked()
    await user.keyboard(' ')
    expect(toggle).toBeChecked()
    expect(screen.getByRole('button', { name: 'ذخیره تغییرات' })).toBeDisabled()
  })

  it('starts without an admin, describes each switch, and saves only on demand', async () => {
    const saves: unknown[] = []
    const user = settings()
    server.use(http.put(base + '/admins/7', async ({ request }) => {
      const body = await request.json()
      saves.push(body)
      return HttpResponse.json(body)
    }))
    const selector = await screen.findByRole('combobox')
    const save = screen.getByRole('button', { name: 'ذخیره تغییرات' })
    expect(selector).toHaveTextContent('ادمین مورد نظر را انتخاب کنید')
    expect(screen.queryByRole('switch')).not.toBeInTheDocument()
    expect(save).toBeDisabled()
    await user.click(selector)
    await user.click(await screen.findByRole('option', { name: /مریم/ }))
    const toggle = await screen.findByRole('switch', { name: title })
    expect(toggle).toHaveAccessibleDescription(description)
    expect(toggle).toBeChecked()
    await user.click(toggle)
    expect(saves).toEqual([])
    await user.click(save)
    await waitFor(() => expect(saves).toEqual([{ disabledActions: ['payments.approve'] }]))
    expect(toggle).not.toBeChecked()
    await waitFor(() => expect(save).toBeDisabled())
  })

  it('loads stored restrictions and keeps edits after a failed save', async () => {
    const user = settings()
    server.use(
      http.get(base + '/admins/7', () => HttpResponse.json({ actions, disabledActions: ['payments.approve'] })),
      http.put(base + '/admins/7', () => HttpResponse.error()),
    )
    await user.click(await screen.findByRole('combobox'))
    await user.click(await screen.findByRole('option', { name: /مریم/ }))
    const toggle = await screen.findByRole('switch')
    expect(toggle).not.toBeChecked()
    await user.click(toggle)
    await user.click(screen.getByRole('button', { name: 'ذخیره تغییرات' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('ذخیره نشد')
    expect(toggle).toBeChecked()
    expect(screen.getByRole('button', { name: 'ذخیره تغییرات' })).toBeEnabled()
  })

  it.each([
    ['/users/create?type=admin', 'users.manage', 'admins.manage'],
    ['/projects/edit/7', 'projects.manage', 'projects.manage'],
    ['/users/7/assign-project', 'units.assign', 'units.assign'],
  ] as const)('blocks direct navigation to %s', async (path, action, denied) => {
    server.use(http.get(base + '/me', () => HttpResponse.json({ type: 'admin', disabledActions: [denied] })))
    render(<MemoryRouter initialEntries={[path]}><PermissionsProvider>
      <ActionRoute action={action}>protected form</ActionRoute>
    </PermissionsProvider></MemoryRouter>)
    expect(await screen.findByRole('alert')).toHaveTextContent('اجازه دسترسی')
    expect(screen.queryByText('protected form')).not.toBeInTheDocument()
  })

  it('refreshes an open editing route when the window regains focus', async () => {
    let disabledActions: string[] = []
    server.use(http.get(base + '/me', () => HttpResponse.json({ type: 'admin', disabledActions })))
    render(<MemoryRouter><PermissionsProvider>
      <ActionRoute action="projects.manage">project editor</ActionRoute>
    </PermissionsProvider></MemoryRouter>)
    expect(await screen.findByText('project editor')).toBeVisible()
    disabledActions = ['projects.manage']
    fireEvent.focus(window)
    expect(await screen.findByRole('alert')).toHaveTextContent('اجازه دسترسی')
    expect(screen.queryByText('project editor')).not.toBeInTheDocument()
  })

  it('keeps the users list readable and independently disables edit and delete', async () => {
    server.use(http.get(api_base_url + '/users', () => HttpResponse.json([
      { id: 7, name: 'مریم', lastName: 'احمدی', type: 'free' },
    ])))
    const user = userEvent.setup()
    render(<MemoryRouter>
      <AccessContext.Provider value={{ type: 'admin', disabledActions: ['users.manage', 'users.delete'] }}>
        <UsersList />
      </AccessContext.Provider>
    </MemoryRouter>)
    await screen.findByText('مریم')
    await user.click(await screen.findByRole('button', { name: 'عملیات' }))
    expect(await screen.findByRole('button', { name: 'ویرایش' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'حذف' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'تایید کاربر' })).toBeEnabled()
    await user.keyboard('{Escape}')
    fireEvent.contextMenu(screen.getByText('مریم'))
    expect(await screen.findByRole('menuitem', { name: 'ویرایش' })).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByRole('menuitem', { name: 'حذف' })).toHaveAttribute('aria-disabled', 'true')
  })

  it('omits confirmation when editing a receipt without approval rights', async () => {
    let submitted: FormData | undefined
    server.use(
      http.get(api_base_url + '/users', () => HttpResponse.json([{ id: 7, name: 'مریم', lastName: 'احمدی' }])),
      http.get(api_base_url + '/pre-selling/user/7', () => HttpResponse.json([
        { id: 15, userId: 7, area: 100, project: { id: 2, name: 'نمونه' } },
      ])),
      http.patch(api_base_url + '/transaction/12', async ({ request }) => {
        submitted = await request.formData()
        return HttpResponse.json({ id: 12 })
      }),
    )
    const user = userEvent.setup()
    render(<AccessContext.Provider value={{ type: 'admin', disabledActions: ['payments.approve'] }}>
      <PresellingTransactionCreate isEdit userInfo={admin}
        initialValues={{ id: 12, userId: 7, amount: 500, presellingId: 15, isConfirmed: true }} />
    </AccessContext.Provider>)
    expect(screen.getByRole('checkbox', { name: 'تایید شده' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'ذخیره تغییرات' }))
    await waitFor(() => expect(submitted).toBeDefined())
    expect(submitted?.has('isConfirmed')).toBe(false)
  })
})
