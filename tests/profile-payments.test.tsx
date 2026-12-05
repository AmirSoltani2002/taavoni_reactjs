import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { api_base_url } from '@/config'
import ProfilePage from '@/pages/users/profile'
import { server } from './mocks/server'

function LocationProbe() {
  const location = useLocation()
  return <div aria-label="مسیر فعلی">{location.pathname}{location.hash}</div>
}

describe('ProfilePage payments', () => {
  it('labels final transactions as construction payments', async () => {
    server.use(
      http.get(api_base_url + '/users/profile', () =>
        HttpResponse.json({
          id: 3,
          name: 'کاربر',
          lastName: 'آزمایشی',
          sex: 'male',
          type: 'free',
          accepted: true,
        }),
      ),
      http.get(api_base_url + '/user-doc/profile', () =>
        HttpResponse.json([]),
      ),
      http.get(api_base_url + '/transaction/profile/score', () =>
        HttpResponse.json({}),
      ),
      http.get(api_base_url + '/transaction/profile', () =>
        HttpResponse.json([]),
      ),
      http.get(api_base_url + '/users/pre-selling', () =>
        HttpResponse.json([]),
      ),
      http.get(api_base_url + '/subprojects/profile', () =>
        HttpResponse.json([]),
      ),
      http.get(api_base_url + '/final-transaction/profile', () =>
        HttpResponse.json([
          {
            id: 7,
            userId: 3,
            subProjectId: 11,
            amount: 1_000_000,
            bank: 'بانک مبدا',
            targetBank: 'بانک مقصد',
            number: 'transaction-7',
            isConfirmed: true,
            date: '2026-08-29T00:00:00.000Z',
          },
        ]),
      ),
    )

    render(
      <MemoryRouter initialEntries={['/dashboard#payments']}>
        <ProfilePage />
      </MemoryRouter>,
    )

    await waitFor(() => {
      expect(screen.getAllByText('پرداخت‌های ساخت')).toHaveLength(2)
    })
    expect(screen.queryByText('پرداخت‌های ملک')).not.toBeInTheDocument()
    expect(await screen.findAllByText(/ریال/)).toHaveLength(4)
    expect(screen.queryByText(/تومان/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'ثبت رسید پرداخت جدید' })).not.toBeInTheDocument()
  })

  it.each([
    {
      name: 'land',
      viewerType: 'admin',
      buttonIndex: 0,
      endpoint: '/transaction',
      relationEndpoint: '/pre-selling/user/3',
      relationField: 'presellingId',
      relationId: 10,
      relationLabel: /پیش‌فروش/,
      relation: { id: 10, userId: 3, area: 100, project: { id: 2, name: 'پروژه نمونه' } },
    },
    {
      name: 'construction',
      viewerType: 'system',
      buttonIndex: 1,
      endpoint: '/final-transaction',
      relationEndpoint: '/subprojects/user/3',
      relationField: 'subProjectId',
      relationId: 11,
      relationLabel: /واحد/,
      relation: { id: 11, userId: 3, unitNumber: 4, block: { name: 'بلوک الف', project: { name: 'پروژه نمونه' } } },
    },
  ])('creates a $name payment for the fixed user and stays on the payment tab', async (payment) => {
    const targetUser = {
      id: 3,
      name: 'کاربر',
      lastName: 'آزمایشی',
      sex: 'male',
      type: 'free',
      accepted: true,
    }
    let submittedForm: FormData | undefined
    let created = false
    let attempts = 0
    let paymentFetches = 0
    const createdPayment = {
      id: 44,
      userId: 3,
      amount: 1_000_000,
      isConfirmed: true,
      user: targetUser,
      [payment.relationField]: payment.relationId,
      [payment.name === 'land' ? 'preselling' : 'subProject']: payment.relation,
    }
    server.use(
      http.get(api_base_url + '/users/3', () => HttpResponse.json(targetUser)),
      http.get(api_base_url + '/users/profile', () =>
        HttpResponse.json({ id: 1, type: payment.viewerType, accepted: true }),
      ),
      http.get(api_base_url + '/user-doc/user/3', () => HttpResponse.json([])),
      http.get(api_base_url + '/transaction/score', () => HttpResponse.json({})),
      http.get(api_base_url + '/pre-selling/user/3', () =>
        HttpResponse.json(payment.name === 'land' ? [payment.relation] : []),
      ),
      http.get(api_base_url + '/subprojects/user/3', () =>
        HttpResponse.json(payment.name === 'construction' ? [payment.relation] : []),
      ),
      http.get(api_base_url + '/transaction/users/3', () => {
        if (payment.name === 'land') paymentFetches += 1
        return HttpResponse.json(created && payment.name === 'land' ? [createdPayment] : [])
      }),
      http.get(api_base_url + '/final-transaction/users/3', () => {
        if (payment.name === 'construction') paymentFetches += 1
        return HttpResponse.json(created && payment.name === 'construction' ? [createdPayment] : [])
      }),
      http.post(api_base_url + payment.endpoint, async ({ request }) => {
        submittedForm = await request.formData()
        attempts += 1
        if (attempts === 1) {
          return HttpResponse.json({ message: 'خطا در ثبت رسید' }, { status: 400 })
        }
        created = true
        return HttpResponse.json({ id: 44 })
      }),
    )
    const user = userEvent.setup()

    render(
      <MemoryRouter initialEntries={['/users/3#payments']}>
        <Routes>
          <Route path="/users/:userId" element={<><ProfilePage /><LocationProbe /></>} />
        </Routes>
      </MemoryRouter>,
    )

    const createButtons = await screen.findAllByRole('button', { name: 'ثبت رسید پرداخت جدید' })
    expect(createButtons).toHaveLength(2)
    await user.click(createButtons[payment.buttonIndex])

    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByRole('heading', { name: 'ثبت رسید پرداخت جدید' })).toBeVisible()
    expect(within(dialog).getByRole('textbox', { name: 'کاربر' })).toBeDisabled()
    expect(within(dialog).getByRole('textbox', { name: 'کاربر' })).toHaveValue('کاربر آزمایشی')
    await user.selectOptions(
      within(dialog).getByRole('combobox', { name: payment.relationLabel }),
      String(payment.relationId),
    )
    await user.type(within(dialog).getByRole('textbox', { name: /مبلغ \(ریال\)/ }), '1000000')
    const fetchesBeforeSave = paymentFetches
    await user.click(within(dialog).getByRole('button', { name: 'ثبت رسید پرداخت' }))

    await waitFor(() => expect(attempts).toBe(1))
    expect(screen.getByRole('dialog')).toBeVisible()
    expect(paymentFetches).toBe(fetchesBeforeSave)
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'ثبت رسید پرداخت' })).toBeEnabled())
    await user.click(within(dialog).getByRole('button', { name: 'ثبت رسید پرداخت' }))

    await waitFor(() => expect(attempts).toBe(2))
    expect(submittedForm?.get('userId')).toBe('3')
    expect(submittedForm?.get(payment.relationField)).toBe(String(payment.relationId))
    expect(submittedForm?.get('amount')).toBe('1000000')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await waitFor(() => expect(paymentFetches).toBeGreaterThan(fetchesBeforeSave))
    expect(screen.getByLabelText('مسیر فعلی')).toHaveTextContent('/users/3#payments')
    expect(await screen.findAllByText('1 تراکنش')).toHaveLength(2)

    await user.click(screen.getAllByRole('button', { name: 'ثبت رسید پرداخت جدید' })[payment.buttonIndex])
    expect(within(screen.getByRole('dialog')).getByRole('textbox', { name: 'کاربر' })).toHaveValue('کاربر آزمایشی')
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'انصراف' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('shows the full transaction actions when an administrator views a user', async () => {
    const targetUser = {
      id: 3,
      name: 'کاربر',
      lastName: 'آزمایشی',
      sex: 'male',
      type: 'free',
      accepted: true,
    }
    server.use(
      http.get(api_base_url + '/users/3', () => HttpResponse.json(targetUser)),
      http.get(api_base_url + '/users/profile', () =>
        HttpResponse.json({
          id: 1,
          name: 'مدیر',
          lastName: 'سامانه',
          type: 'admin',
          accepted: true,
        }),
      ),
      http.get(api_base_url + '/users', () =>
        HttpResponse.json([targetUser]),
      ),
      http.get(api_base_url + '/user-doc/user/3', () => HttpResponse.json([])),
      http.get(api_base_url + '/transaction/score', () => HttpResponse.json({})),
      http.get(api_base_url + '/transaction/users/3', () =>
        HttpResponse.json([
          {
            id: 6,
            userId: 3,
            presellingId: 10,
            amount: 2_000_000,
            bank: 'بانک مبدا',
            targetBank: 'بانک مقصد',
            number: 'transaction-6',
            document: 'receipt.pdf',
            isConfirmed: false,
            date: '2026-08-29T00:00:00.000Z',
            user: targetUser,
            preselling: {
              id: 10,
              userId: 3,
              area: 100,
              project: { id: 2, name: 'پروژه نمونه' },
            },
          },
        ]),
      ),
      http.get(api_base_url + '/pre-selling/user/3', () =>
        HttpResponse.json([
          {
            id: 10,
            userId: 3,
            area: 100,
            project: { id: 2, name: 'پروژه نمونه' },
          },
        ]),
      ),
      http.get(api_base_url + '/subprojects/user/3', () => HttpResponse.json([])),
      http.get(api_base_url + '/final-transaction/users/3', () =>
        HttpResponse.json([]),
      ),
    )
    const user = userEvent.setup()

    render(
      <MemoryRouter initialEntries={['/users/3#payments']}>
        <Routes>
          <Route path="/users/:userId" element={<ProfilePage />} />
        </Routes>
      </MemoryRouter>,
    )

    await user.click(await screen.findByRole('button', { name: 'عملیات' }))
    expect(
      await screen.findByRole('button', { name: /مشاهده مستندات/ }),
    ).toBeVisible()
    expect(
      screen.getByRole('button', { name: /دریافت مستندات/ }),
    ).toBeVisible()
    expect(screen.getByRole('button', { name: /تایید/ })).toBeVisible()
    expect(
      screen.getByRole('button', { name: /ویرایش تراکنش/ }),
    ).toBeVisible()
    expect(screen.getByRole('button', { name: 'حذف' })).toBeVisible()

    await user.click(screen.getByRole('button', { name: /ویرایش تراکنش/ }))
    expect(
      await screen.findByRole('heading', { name: 'ویرایش تراکنش' }),
    ).toBeVisible()
    expect(screen.getByRole('button', { name: 'ذخیره تغییرات' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'انصراف' })).toBeVisible()
  })
})
