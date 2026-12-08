import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { api_base_url } from '@/config'
import ProfilePage from '@/pages/users/profile'
import { server } from './mocks/server'

const targetUser = {
  id: 3,
  name: 'کاربر',
  lastName: 'آزمایشی',
  sex: 'male',
  type: 'free',
  accepted: true,
}

function LocationProbe() {
  const location = useLocation()
  return <div aria-label="مسیر فعلی">{location.pathname}{location.hash}</div>
}

function renderProfile(viewerType: string) {
  server.use(
    http.get(api_base_url + '/users/3', () => HttpResponse.json(targetUser)),
    http.get(api_base_url + '/users/profile', () =>
      HttpResponse.json({ id: 1, type: viewerType, accepted: true }),
    ),
    http.get(api_base_url + '/user-doc/user/3', () => HttpResponse.json([])),
    http.get(api_base_url + '/transaction/score', () => HttpResponse.json({})),
    http.get(api_base_url + '/transaction/users/3', () => HttpResponse.json([])),
    http.get(api_base_url + '/subprojects/user/3', () => HttpResponse.json([])),
    http.get(api_base_url + '/final-transaction/users/3', () => HttpResponse.json([])),
  )

  render(
    <MemoryRouter initialEntries={['/users/3#projects']}>
      <Routes>
        <Route path="/users/:userId" element={<><ProfilePage /><LocationProbe /></>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('ProfilePage presellings', () => {
  it.each(['admin', 'system'])('creates presellings for the fixed user as %s and stays on the projects tab', async (viewerType) => {
    const records: { id: number; userId: number; projectId: number; area: number; project: { id: number; name: string } }[] = []
    const submitted: unknown[] = []
    let fetches = 0
    server.use(
      http.get(api_base_url + '/pre-selling/user/3', () => {
        fetches += 1
        return HttpResponse.json(records)
      }),
      http.get(api_base_url + '/projects/all/name', () =>
        HttpResponse.json([{ id: 7, name: 'پروژه نمونه' }]),
      ),
      http.post(api_base_url + '/pre-selling', async ({ request }) => {
        const body = await request.json() as { userId: number; projectId: number; area: number }
        submitted.push(body)
        records.push({ id: records.length + 1, ...body, project: { id: 7, name: 'پروژه نمونه' } })
        return HttpResponse.json(records[records.length - 1])
      }),
    )
    const user = userEvent.setup()
    renderProfile(viewerType)

    const createButton = await screen.findByRole('button', { name: 'ثبت پیش‌فروش جدید' })
    await user.click(createButton)
    let dialog = screen.getByRole('dialog')
    expect(within(dialog).getByRole('heading', { name: 'ثبت پیش‌فروش جدید' })).toBeVisible()
    expect(within(dialog).getByRole('textbox', { name: 'کاربر' })).toBeDisabled()
    expect(within(dialog).getByRole('textbox', { name: 'کاربر' })).toHaveValue('کاربر آزمایشی')
    await user.selectOptions(within(dialog).getByRole('combobox', { name: /پروژه/ }), '7')
    await user.type(within(dialog).getByRole('textbox', { name: /مساحت/ }), '120')
    const fetchesBeforeSave = fetches
    await user.click(within(dialog).getByRole('button', { name: 'ثبت پیش‌فروش' }))

    await waitFor(() => expect(submitted).toEqual([{ userId: 3, projectId: 7, area: 120 }]))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await waitFor(() => expect(fetches).toBeGreaterThan(fetchesBeforeSave))
    expect(within(await screen.findByRole('table')).getByText('پروژه نمونه')).toBeVisible()
    expect(screen.getByLabelText('مسیر فعلی')).toHaveTextContent('/users/3#projects')

    await user.click(createButton)
    dialog = screen.getByRole('dialog')
    expect(within(dialog).getByRole('textbox', { name: 'کاربر' })).toHaveValue('کاربر آزمایشی')
    await user.selectOptions(within(dialog).getByRole('combobox', { name: /پروژه/ }), '7')
    await user.type(within(dialog).getByRole('textbox', { name: /مساحت/ }), '80')
    await user.click(within(dialog).getByRole('button', { name: 'ثبت پیش‌فروش' }))
    await waitFor(() => expect(submitted).toEqual([
      { userId: 3, projectId: 7, area: 120 },
      { userId: 3, projectId: 7, area: 80 },
    ]))
    expect(screen.getByLabelText('مسیر فعلی')).toHaveTextContent('/users/3#projects')
  })

  it('keeps the form open after a failed save', async () => {
    let attempts = 0
    server.use(
      http.get(api_base_url + '/pre-selling/user/3', () => HttpResponse.json([])),
      http.get(api_base_url + '/projects/all/name', () =>
        HttpResponse.json([{ id: 7, name: 'پروژه نمونه' }]),
      ),
      http.post(api_base_url + '/pre-selling', () => {
        attempts += 1
        return HttpResponse.json({ message: 'خطا در ثبت پیش‌فروش' }, { status: 400 })
      }),
    )
    const user = userEvent.setup()
    renderProfile('admin')

    await user.click(await screen.findByRole('button', { name: 'ثبت پیش‌فروش جدید' }))
    const dialog = screen.getByRole('dialog')
    await user.selectOptions(within(dialog).getByRole('combobox', { name: /پروژه/ }), '7')
    await user.type(within(dialog).getByRole('textbox', { name: /مساحت/ }), '120')
    await user.click(within(dialog).getByRole('button', { name: 'ثبت پیش‌فروش' }))

    await waitFor(() => expect(attempts).toBe(1))
    expect(dialog).toBeVisible()
    expect(within(dialog).getByRole('textbox', { name: 'کاربر' })).toHaveValue('کاربر آزمایشی')
  })

  it('does not submit a preselling with zero area', async () => {
    let attempts = 0
    server.use(
      http.get(api_base_url + '/pre-selling/user/3', () => HttpResponse.json([])),
      http.get(api_base_url + '/projects/all/name', () =>
        HttpResponse.json([{ id: 7, name: 'پروژه نمونه' }]),
      ),
      http.post(api_base_url + '/pre-selling', () => {
        attempts += 1
        return HttpResponse.json({ id: 1 })
      }),
    )
    const user = userEvent.setup()
    renderProfile('admin')

    await user.click(await screen.findByRole('button', { name: 'ثبت پیش‌فروش جدید' }))
    const dialog = screen.getByRole('dialog')
    await user.selectOptions(within(dialog).getByRole('combobox', { name: /پروژه/ }), '7')
    await user.type(within(dialog).getByRole('textbox', { name: /مساحت/ }), '0')
    await user.click(within(dialog).getByRole('button', { name: 'ثبت پیش‌فروش' }))

    expect(attempts).toBe(0)
    expect(dialog).toBeVisible()
  })

  it('hides the create button from non-administrative viewers', async () => {
    server.use(http.get(api_base_url + '/pre-selling/user/3', () => HttpResponse.json([])))
    renderProfile('free')

    expect(await screen.findByText('پروژه پیش‌فروشی ثبت نشده است.')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'ثبت پیش‌فروش جدید' })).not.toBeInTheDocument()
  })
})
