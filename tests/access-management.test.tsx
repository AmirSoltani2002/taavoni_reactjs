import { render, screen } from '@testing-library/react'
import { HttpResponse, http } from 'msw'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { AppSidebar } from '@/components/app-sidebar'
import { SidebarProvider } from '@/components/ui/sidebar'
import { api_base_url } from '@/config'
import AccessManagement from '@/pages/access-management'
import UsersList from '@/pages/users/userList'
import { server } from './mocks/server'

describe('System access management', () => {
  it.each([
    { type: 'system', visible: true },
    { type: 'admin', visible: false },
    { type: 'free', visible: false },
  ])('shows the sidebar link only to system, for a $type user', async ({ type, visible }) => {
    server.use(
      http.get(api_base_url + '/users/profile', () => HttpResponse.json({ id: 1, name: type, type })),
      http.get(api_base_url + '/other-tickets/profile', () => HttpResponse.json([])),
    )
    render(
      <MemoryRouter>
        <SidebarProvider><AppSidebar /></SidebarProvider>
      </MemoryRouter>,
    )

    await screen.findByRole('heading', { name: type })
    if (visible) {
      expect(await screen.findByRole('link', { name: 'مدیریت دسترسی‌ها' })).toHaveAttribute('href', '/access-management')
    } else {
      expect(screen.queryByRole('link', { name: 'مدیریت دسترسی‌ها' })).not.toBeInTheDocument()
    }
  })

  it.each([
    { type: 'system', allowed: true },
    { type: 'admin', allowed: false },
    { type: 'free', allowed: false },
  ])('allows direct page access only to system, for a $type user', async ({ type, allowed }) => {
    server.use(
      http.get(api_base_url + '/users/profile', () => HttpResponse.json({ id: 1, type })),
      http.get(api_base_url + '/access-management/admins', () => HttpResponse.json([])),
    )
    render(<MemoryRouter><AccessManagement /></MemoryRouter>)

    if (allowed) {
      expect(await screen.findByRole('heading', { name: 'مدیریت دسترسی‌ها' })).toBeVisible()
    } else {
      expect(await screen.findByRole('alert')).toHaveTextContent('شما اجازه دسترسی به این صفحه را ندارید')
    }
  })

  it('uses distinct icons beside system and admin names in the users list', async () => {
    server.use(
      http.get(api_base_url + '/users', () => HttpResponse.json([
        { id: 1, name: 'مدیر', lastName: 'سامانه', nationalNumber: 'ADMIN000', type: 'system' },
        { id: 2, name: 'ادمین', lastName: 'پشتیبانی', nationalNumber: 'ADMIN001', type: 'admin' },
      ])),
    )
    render(<MemoryRouter><UsersList /></MemoryRouter>)

    expect(await screen.findByRole('img', { name: 'مدیر سامانه' })).toBeVisible()
    expect(await screen.findByRole('img', { name: 'ادمین' })).toBeVisible()
  })
})
