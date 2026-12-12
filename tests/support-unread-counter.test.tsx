import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { AppSidebar } from '@/components/app-sidebar'
import { SidebarProvider } from '@/components/ui/sidebar'
import { api_base_url } from '@/config'
import ChatPage from '@/pages/tickets/chat'
import { server } from './mocks/server'

const unreadTicket = { id: 1, type: 'پشتیبانی', closed: false, recieverRead: false, user: { type: 'free' } }

function NavigateButton() {
  const navigate = useNavigate()
  return <button onClick={() => navigate('/guide')}>رفتن به راهنما</button>
}

function renderSidebar() {
  render(
    <MemoryRouter initialEntries={['/dashboard']}>
      <SidebarProvider>
        <AppSidebar />
        <NavigateButton />
      </SidebarProvider>
    </MemoryRouter>,
  )
}

describe('Support unread counter', () => {
  it.each(['admin', 'system'])('shows open unread user tickets in Persian digits for %s', async (type) => {
    server.use(
      http.get(api_base_url + '/users/profile', () => HttpResponse.json({ id: 10, type })),
      http.get(api_base_url + '/other-tickets/profile', () => HttpResponse.json([
        unreadTicket,
        { ...unreadTicket, id: 2 },
        { ...unreadTicket, id: 3, recieverRead: true },
        { ...unreadTicket, id: 4, closed: true },
        { ...unreadTicket, id: 5, user: { type: 'admin' } },
        { ...unreadTicket, id: 6, user: { type: 'system' } },
      ])),
    )

    renderSidebar()

    const badge = await screen.findByLabelText('۲ درخواست پشتیبانی خوانده‌نشده')
    expect(badge).toBeVisible()
    expect(badge).toHaveTextContent('۲')
    expect(screen.getByRole('link', { name: /پشتیبانی/ })).toContainElement(badge)
  })

  it('hides the count when no open user ticket is unread', async () => {
    server.use(
      http.get(api_base_url + '/users/profile', () => HttpResponse.json({ id: 10, type: 'admin' })),
      http.get(api_base_url + '/other-tickets/profile', () => HttpResponse.json([
        { ...unreadTicket, recieverRead: true },
        { ...unreadTicket, id: 2, closed: true },
      ])),
    )

    renderSidebar()

    expect(await screen.findByRole('link', { name: 'پشتیبانی' })).toBeVisible()
    expect(screen.queryByLabelText(/درخواست پشتیبانی خوانده‌نشده/)).not.toBeInTheDocument()
  })

  it('does not request the admin ticket list for a regular user', async () => {
    let ticketRequests = 0
    server.use(
      http.get(api_base_url + '/users/profile', () => HttpResponse.json({ id: 10, name: 'کاربر', type: 'free' })),
      http.get(api_base_url + '/other-tickets/profile', () => {
        ticketRequests += 1
        return HttpResponse.json([unreadTicket])
      }),
    )

    renderSidebar()

    expect(await screen.findByRole('heading', { name: 'کاربر' })).toBeVisible()
    expect(screen.getByRole('link', { name: 'پشتیبانی' })).toBeVisible()
    expect(ticketRequests).toBe(0)
  })

  it('refreshes the count after navigation and when the tab becomes visible', async () => {
    let tickets = [unreadTicket]
    let ticketRequests = 0
    server.use(
      http.get(api_base_url + '/users/profile', () => HttpResponse.json({ id: 10, type: 'admin' })),
      http.get(api_base_url + '/other-tickets/profile', () => {
        ticketRequests += 1
        return HttpResponse.json(tickets)
      }),
    )

    renderSidebar()
    expect(await screen.findByLabelText('۱ درخواست پشتیبانی خوانده‌نشده')).toBeVisible()

    tickets = [unreadTicket, { ...unreadTicket, id: 2 }]
    await userEvent.click(screen.getByRole('button', { name: 'رفتن به راهنما' }))
    expect(await screen.findByLabelText('۲ درخواست پشتیبانی خوانده‌نشده')).toBeVisible()

    tickets = []
    fireEvent(document, new Event('visibilitychange'))
    await waitFor(() => expect(ticketRequests).toBe(3))
    await waitFor(() => expect(screen.queryByLabelText(/درخواست پشتیبانی خوانده‌نشده/)).not.toBeInTheDocument())
  })

  it('clears the count when opening a ticket marks it read', async () => {
    let read = false
    let releasePatch: (() => void) | undefined
    const patches: unknown[] = []
    server.use(
      http.get(api_base_url + '/users/profile', () => HttpResponse.json({ id: 10, type: 'admin' })),
      http.get(api_base_url + '/users/3', () => HttpResponse.json({ id: 3, name: 'کاربر', type: 'free' })),
      http.get(api_base_url + '/other-tickets/profile', () =>
        HttpResponse.json([{ ...unreadTicket, userId: 3, recieverRead: read }]),
      ),
      http.get(api_base_url + '/other-tickets/chat/1', () =>
        HttpResponse.json([{ ...unreadTicket, userId: 3, chats: [] }]),
      ),
      http.patch(api_base_url + '/other-tickets/1', async ({ request }) => {
        patches.push(await request.json())
        await new Promise<void>((resolve) => { releasePatch = resolve })
        read = true
        return HttpResponse.json({ id: 1, recieverRead: true })
      }),
    )

    render(
      <MemoryRouter initialEntries={['/tickets/other/1']}>
        <SidebarProvider>
          <AppSidebar />
          <Routes>
            <Route path="/tickets/:ticketType/:ticketId" element={<ChatPage />} />
          </Routes>
        </SidebarProvider>
      </MemoryRouter>,
    )

    expect(await screen.findByLabelText('۱ درخواست پشتیبانی خوانده‌نشده')).toBeVisible()
    await waitFor(() => expect(releasePatch).toBeDefined())
    expect(patches).toEqual([{ recieverRead: true }])

    await act(async () => { releasePatch?.() })
    await waitFor(() => expect(screen.queryByLabelText(/درخواست پشتیبانی خوانده‌نشده/)).not.toBeInTheDocument())
  })
})
