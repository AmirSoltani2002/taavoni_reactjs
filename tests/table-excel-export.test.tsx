import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import type { ColumnDef } from '@tanstack/react-table'
import { DataTable } from '@/components/ui/data-table'
import { api_base_url } from '@/config'
import UsersList from '@/pages/users/userList'
import ProjectsList from '@/pages/projects/list'
import PreSellingList from '@/pages/preselling/list'
import PresellingTransactionsList from '@/pages/transactions/preselling-list'
import FinalTransactionsList from '@/pages/transactions/final-list'
import TransactionSummaryList from '@/pages/transactions/sum-list'
import type { ReceiptType } from '@/pages/transactions/summary'
import { server } from './mocks/server'

const { writeXlsx, toFile } = vi.hoisted(() => {
  const toFile = vi.fn(async (name: string) => { void name })
  return {
    toFile,
    writeXlsx: vi.fn((rows: (string | number)[][], options: { rightToLeft: boolean }) => {
      void rows
      void options
      return { toFile }
    }),
  }
})

vi.mock('write-excel-file/browser', () => ({ default: writeXlsx }))

const exportButton = () => screen.getByRole('button', { name: 'دریافت در قالب اکسل' })
const exportedRows = () => writeXlsx.mock.calls[0][0]
const profile = (type: string) =>
  server.use(http.get(api_base_url + '/users/profile', () => HttpResponse.json({ id: 1, type })))

describe('admin table Excel export', () => {
  it('exports sorted rows with numeric amount cells and no action column', async () => {
    const columns: ColumnDef<{ id: number; name: string; amount: number }>[] = [
      { accessorKey: 'name', header: 'نام' },
      { accessorKey: 'amount', header: 'مبلغ', meta: { exportNumber: ({ row }) => row.original.amount }, cell: ({ row }) => `${row.original.amount.toLocaleString('fa-IR')} ریال` },
    ]
    const user = userEvent.setup()
    render(<DataTable columns={columns} data={[{ id: 1, name: 'ب', amount: 200 }, { id: 2, name: 'آ', amount: 100 }]} tableName="items" exportFileName="items.xlsx" />)

    await user.click(screen.getByRole('columnheader', { name: 'نام' }))
    await user.click(exportButton())

    await waitFor(() => expect(toFile).toHaveBeenCalledWith('items.xlsx'))
    expect(exportedRows()).toEqual([
      ['نام', 'مبلغ'],
      ['آ', 100],
      ['ب', 200],
    ])
    expect(writeXlsx.mock.calls[0][1]).toEqual({ rightToLeft: true })
  })

  it('exports zero as a number and missing numeric values as blank cells', async () => {
    const columns: ColumnDef<{ id: number; amount?: number }>[] = [
      { accessorKey: 'amount', header: 'مبلغ', meta: { exportNumber: ({ row }) => row.original.amount ?? null }, cell: ({ row }) => row.original.amount === undefined ? '-' : `${row.original.amount.toLocaleString('fa-IR')} ریال` },
    ]
    const user = userEvent.setup()
    render(<DataTable columns={columns} data={[{ id: 1, amount: 0 }, { id: 2 }]} exportFileName="amounts.xlsx" />)

    await user.click(exportButton())
    await waitFor(() => expect(toFile).toHaveBeenCalledWith('amounts.xlsx'))
    expect(exportedRows()).toEqual([['مبلغ'], [0], ['']])
  })

  it('keeps the export visible but disabled for an empty table', () => {
    const columns: ColumnDef<{ id: number; name: string }>[] = [{ accessorKey: 'name', header: 'نام' }]
    render(<DataTable columns={columns} data={[]} exportFileName="empty.xlsx" />)
    expect(exportButton()).toBeDisabled()
    expect(writeXlsx).not.toHaveBeenCalled()
  })

  it('exports only searched users', async () => {
    server.use(http.get(api_base_url + '/users', () => HttpResponse.json([
      { id: 1, identifier: 'A001', name: 'سارا', lastName: 'سلیمی', nationalNumber: '0012345678', type: 'free', sex: 'female' },
      { id: 2, identifier: 'B002', name: 'علی', lastName: 'رضایی', nationalNumber: '0098765432', type: 'free', sex: 'male' },
    ])))
    const user = userEvent.setup()
    render(<MemoryRouter><UsersList /></MemoryRouter>)
    await screen.findByText('سارا')
    await user.type(screen.getByRole('textbox', { name: 'جستجو در کاربران' }), 'سارا')
    await user.click(exportButton())

    await waitFor(() => expect(toFile).toHaveBeenCalledWith('users.xlsx'))
    expect(exportedRows()).toHaveLength(2)
    expect(exportedRows()[1]).toContain('سارا')
    expect(exportedRows()[1]).not.toContain('علی')
    expect(exportedRows()[1]).toContain('0012345678')
    expect(exportedRows()[0]).not.toContain('عملیات')
  })

  it('offers the projects workbook to admins and hides it from regular users', async () => {
    server.use(http.get(api_base_url + '/projects/all', () => HttpResponse.json([
      { id: 7, name: 'پروژه آفتاب', address: 'تهران', landArea: 420, startDate: '2026-01-01', blocks: [] },
    ])))
    profile('admin')
    const user = userEvent.setup()
    const view = render(<MemoryRouter><ProjectsList /></MemoryRouter>)
    await screen.findByText('پروژه آفتاب')
    await user.click(exportButton())
    await waitFor(() => expect(toFile).toHaveBeenCalledWith('projects.xlsx'))
    expect(exportedRows()[0]).toEqual(['نام پروژه', 'نشانی', 'مساحت زمین', 'تاریخ شروع', 'تاریخ پایان', 'تعداد بلوک', 'تاریخ ایجاد'])
    expect(exportedRows()[1]).toContain('پروژه آفتاب')
    expect(exportedRows()[1][2]).toBe(420)
    expect(exportedRows()[1][5]).toBe(0)

    view.unmount()
    profile('free')
    render(<MemoryRouter><ProjectsList /></MemoryRouter>)
    await screen.findByText('پروژه آفتاب')
    expect(screen.queryByRole('button', { name: 'دریافت در قالب اکسل' })).not.toBeInTheDocument()
  })

  it('exports only filtered presellings', async () => {
    profile('system')
    server.use(
      http.get(api_base_url + '/pre-selling', () => HttpResponse.json([
        { id: 1, userId: 2, user: { id: 2, name: 'سارا' }, project: { id: 7, name: 'آفتاب' }, area: 80, totalPrice: 100 },
        { id: 2, userId: 3, user: { id: 3, name: 'علی' }, project: { id: 8, name: 'بهار' }, area: 90, totalPrice: 200 },
      ])),
      http.get(api_base_url + '/projects/all/name', () => HttpResponse.json([{ id: 7, name: 'آفتاب' }, { id: 8, name: 'بهار' }])),
      http.get(api_base_url + '/users', () => HttpResponse.json([])),
      http.get(api_base_url + '/transaction', () => HttpResponse.json([])),
    )
    const user = userEvent.setup()
    render(<MemoryRouter><PreSellingList /></MemoryRouter>)
    await screen.findByRole('table')
    await user.selectOptions(screen.getByLabelText('فیلتر بر اساس پروژه'), '7')
    await user.click(exportButton())

    await waitFor(() => expect(toFile).toHaveBeenCalledWith('preselling.xlsx'))
    expect(exportedRows()).toEqual([
      ['نام کاربر', 'پروژه', 'مساحت (متر مربع)', 'قیمت کل (تومان)'],
      ['سارا', 'آفتاب', 80, 100],
    ])
  })

  it.each([
    { type: 'preselling', endpoint: '/transaction', fileName: 'preselling-transactions.xlsx', Component: PresellingTransactionsList },
    { type: 'final', endpoint: '/final-transaction', fileName: 'final-transactions.xlsx', Component: FinalTransactionsList },
  ])('exports the bank-filtered $type receipt table', async ({ type, endpoint, fileName, Component }) => {
    profile('admin')
    const receipts = [
      { id: 1, userId: 2, user: { id: 2, name: 'سارا' }, amount: 100, targetBank: 'بانک الف', number: 'A1' },
      { id: 2, userId: 3, user: { id: 3, name: 'علی' }, amount: 200, targetBank: 'بانک ب', number: 'B2' },
    ].map(receipt => ({ ...receipt, ...(type === 'preselling'
      ? { preselling: { project: { id: 7, name: 'آفتاب' } } }
      : { subProject: { unitNumber: 1, block: { name: 'بلوک', project: { id: 7, name: 'آفتاب' } } } }) }))
    server.use(
      http.get(api_base_url + endpoint, () => HttpResponse.json(receipts)),
      http.get(api_base_url + '/users', () => HttpResponse.json([])),
      http.get(api_base_url + '/projects/all/name', () => HttpResponse.json([])),
    )
    const user = userEvent.setup()
    render(<MemoryRouter><Component /></MemoryRouter>)
    await screen.findByText('A1')
    await user.selectOptions(screen.getByLabelText('فیلتر بر اساس بانک مقصد'), 'بانک الف')
    await user.click(exportButton())

    await waitFor(() => expect(toFile).toHaveBeenCalledWith(fileName))
    expect(exportedRows()).toHaveLength(2)
    expect(exportedRows()[1]).toContain('A1')
    expect(exportedRows()[1]).not.toContain('B2')
    expect(exportedRows()[1][exportedRows()[0].indexOf('مبلغ')]).toBe(100)
    expect(exportedRows()[0]).not.toContain('عملیات')
  })

  it.each([
    { page: 'preselling', endpoint: '/users/pre-selling', Component: PreSellingList },
    { page: 'preselling receipts', endpoint: '/transaction/profile', Component: PresellingTransactionsList },
    { page: 'final receipts', endpoint: '/final-transaction/profile', Component: FinalTransactionsList },
  ])('hides the $page export from regular users', async ({ endpoint, Component }) => {
    profile('free')
    server.use(
      http.get(api_base_url + endpoint, () => HttpResponse.json([])),
      http.get(api_base_url + '/transaction', () => HttpResponse.json([])),
    )
    render(<MemoryRouter><Component /></MemoryRouter>)
    await screen.findByRole('table')
    expect(screen.queryByRole('button', { name: 'دریافت در قالب اکسل' })).not.toBeInTheDocument()
  })

  it.each<{ type: ReceiptType; endpoint: string }>([
    { type: 'preselling', endpoint: '/transaction' },
    { type: 'final', endpoint: '/final-transaction' },
  ])('exports the filtered $type summary rows and displayed row numbers', async ({ type, endpoint }) => {
    profile('admin')
    const receipts = [
      { id: 1, userId: 2, user: { id: 2, name: 'سارا' }, amount: 100, projectId: 7 },
      { id: 2, userId: 2, user: { id: 2, name: 'سارا' }, amount: 200, projectId: 7 },
      { id: 3, userId: 3, user: { id: 3, name: 'علی' }, amount: 400, projectId: 8 },
    ].map(receipt => ({ ...receipt, ...(type === 'preselling'
      ? { preselling: { project: { id: receipt.projectId, name: `پروژه ${receipt.projectId}` } } }
      : { subProject: { block: { project: { id: receipt.projectId, name: `پروژه ${receipt.projectId}` } } } }) }))
    server.use(http.get(api_base_url + endpoint, () => HttpResponse.json(receipts)))
    const user = userEvent.setup()
    render(<MemoryRouter><TransactionSummaryList type={type} /></MemoryRouter>)
    await screen.findByText('۳۰۰ ریال')
    await user.selectOptions(screen.getByLabelText('فیلتر بر اساس پروژه'), '7')
    await user.click(exportButton())

    await waitFor(() => expect(toFile).toHaveBeenCalledWith(`${type}-transaction-summary.xlsx`))
    expect(exportedRows()[0]).toEqual(['ردیف', 'کاربر', 'پروژه', 'تاریخ اولین پرداخت', 'تاریخ آخرین پرداخت', 'مجموع پرداختی‌ها'])
    expect(exportedRows()).toHaveLength(2)
    expect(exportedRows()[1]).toEqual([1, 'سارا', 'پروژه 7', '—', '—', 300])
  })
})
