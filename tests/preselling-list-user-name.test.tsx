import { render, screen, within } from '@testing-library/react'
import { HttpResponse, http } from 'msw'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { api_base_url } from '@/config'
import PreSellingList from '@/pages/preselling/list'
import { server } from './mocks/server'

describe('Preselling list', () => {
  it('shows the related user full name instead of the preselling record id', async () => {
    server.use(
      http.get(api_base_url + '/users/profile', () => HttpResponse.json({ id: 1, type: 'admin' })),
      http.get(api_base_url + '/pre-selling', () => HttpResponse.json([
        {
          id: 98765,
          userId: 7,
          projectId: 3,
          area: 10,
          totalPrice: 1000,
          user: { id: 7, name: 'علی', lastName: 'رضایی' },
          project: { id: 3, name: 'پروژه تست' },
        },
      ])),
      http.get(api_base_url + '/projects/all/name', () => HttpResponse.json([])),
      http.get(api_base_url + '/users', () => HttpResponse.json([])),
      http.get(api_base_url + '/transaction', () => HttpResponse.json([])),
    )

    render(<MemoryRouter><PreSellingList /></MemoryRouter>)

    const table = await screen.findByRole('table')
    expect(within(table).getByRole('columnheader', { name: 'نام کاربر' })).toBeVisible()
    expect(within(table).getByText('علی رضایی')).toBeVisible()
    expect(within(table).queryByText('98765')).not.toBeInTheDocument()
  })

  it('shows the signed-in user name for their presellings', async () => {
    server.use(
      http.get(api_base_url + '/users/profile', () =>
        HttpResponse.json({ id: 7, type: 'free', name: 'مریم', lastName: 'احمدی' })),
      http.get(api_base_url + '/users/pre-selling', () => HttpResponse.json([
        { id: 98765, userId: 7, projectId: 3, area: 10, totalPrice: 1000,
          project: { id: 3, name: 'پروژه تست' } },
      ])),
      http.get(api_base_url + '/transaction', () => HttpResponse.json([])),
    )

    render(<MemoryRouter><PreSellingList /></MemoryRouter>)

    const table = await screen.findByRole('table')
    expect(within(table).getByText('مریم احمدی')).toBeVisible()
    expect(within(table).queryByText('98765')).not.toBeInTheDocument()
  })
})
