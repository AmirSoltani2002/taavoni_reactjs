import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { api_base_url } from '@/config'
import ProfilePage from '@/pages/users/profile'
import { server } from './mocks/server'

type AccountType = 'admin' | 'system' | 'free' | 'tehranUni'

const documentRecord = {
  id: 10,
  userId: 7,
  detail: 'کارت ملی',
  document: 'national-card.pdf',
  validation: false,
  editedByInvestor: false,
  createdAt: '2026-09-01T00:00:00.000Z',
  updatedAt: '2026-09-01T00:00:00.000Z',
}

function setupProfileRequests(
  viewerType: AccountType,
  targetType: AccountType,
  selected = true,
  documentValidation = false,
  documentEditedByInvestor = false,
) {
  let documents = [
    {
      ...documentRecord,
      validation: documentValidation,
      editedByInvestor: documentEditedByInvestor,
    },
  ]
  let uploadedUserId: string | null = null
  let uploadedFilenames: string[] = []
  const uploads: { userId: string | null; detail: string; fileCount: number }[] = []
  const failedDetails = new Set<string>()
  let editedDetail: string | null = null
  let editedFilename: string | null = null
  let editedFilenames: string[] = []
  const deletedIds: string[] = []
  const verifiedIds: string[] = []
  const viewedIds: string[] = []
  const loadedSections = new Set<string>()
  const target = {
    id: 7,
    name: 'کاربر',
    lastName: 'آزمایشی',
    nationalNumber: '0012345678',
    sex: 'male',
    type: targetType,
    accepted: true,
    isargaryType: 'none',
  }
  const viewer = selected
    ? { ...target, id: 1, type: viewerType }
    : { ...target, type: viewerType }
  const documentPath = selected ? '/user-doc/user/7' : '/user-doc/profile'

  server.use(
    ...(selected
      ? [
          http.get(api_base_url + '/users/7', () => HttpResponse.json(target)),
          http.get(api_base_url + '/users/profile', () => HttpResponse.json(viewer)),
        ]
      : [
          http.get(api_base_url + '/users/profile', () => HttpResponse.json(viewer)),
        ]),
    http.get(api_base_url + documentPath, () => HttpResponse.json(documents)),
    http.get(api_base_url + '/transaction/score', () => {
      loadedSections.add('score')
      return HttpResponse.json({})
    }),
    http.get(api_base_url + '/transaction/profile/score', () => {
      loadedSections.add('score')
      return HttpResponse.json({})
    }),
    http.get(api_base_url + '/transaction/users/7', () => {
      loadedSections.add('transactions')
      return HttpResponse.json([])
    }),
    http.get(api_base_url + '/transaction/profile', () => {
      loadedSections.add('transactions')
      return HttpResponse.json([])
    }),
    http.get(api_base_url + '/pre-selling/user/7', () => {
      loadedSections.add('presellings')
      return HttpResponse.json([])
    }),
    http.get(api_base_url + '/users/pre-selling', () => {
      loadedSections.add('presellings')
      return HttpResponse.json([])
    }),
    http.get(api_base_url + '/subprojects/user/7', () => {
      loadedSections.add('subprojects')
      return HttpResponse.json([])
    }),
    http.get(api_base_url + '/subprojects/profile', () => {
      loadedSections.add('subprojects')
      return HttpResponse.json([])
    }),
    http.get(api_base_url + '/final-transaction/users/7', () => {
      loadedSections.add('finalTransactions')
      return HttpResponse.json([])
    }),
    http.get(api_base_url + '/final-transaction/profile', () => {
      loadedSections.add('finalTransactions')
      return HttpResponse.json([])
    }),
    http.post(api_base_url + '/user-doc', async ({ request }) => {
      const body = new TextDecoder().decode(await request.arrayBuffer())
      uploadedUserId = body.match(/name="userId"\r\n\r\n([^\r]+)/)?.[1] ?? null
      uploadedFilenames = Array.from(body.matchAll(/name="file"; filename="([^"]+)"/g), (match) => match[1])
      const detail = body.match(/name="detail"\r\n\r\n([^\r]*)/)?.[1] ?? ''
      uploads.push({ userId: uploadedUserId, detail, fileCount: uploadedFilenames.length })
      if (failedDetails.has(detail)) {
        return HttpResponse.json({ message: 'بارگذاری آزمایشی ناموفق بود' }, { status: 500 })
      }
      documents = [
        ...documents,
        {
          ...documentRecord,
          id: 10 + documents.length,
          detail,
          document: uploadedFilenames.length > 1 ? 'new-documents.zip' : 'new-document.pdf',
          validation: viewerType === 'admin' || viewerType === 'system',
          editedByInvestor: false,
        },
      ]
      return HttpResponse.json(documents[documents.length - 1], { status: 201 })
    }),
    http.delete(api_base_url + '/user-doc/:id', ({ params }) => {
      deletedIds.push(String(params.id))
      documents = documents.filter((document) => document.id !== Number(params.id))
      return HttpResponse.json({ id: Number(params.id) })
    }),
    http.patch(api_base_url + '/user-doc/:id/verify', ({ params }) => {
      verifiedIds.push(String(params.id))
      documents = documents.map((document) =>
        document.id === Number(params.id)
          ? { ...document, validation: true }
          : document,
      )
      return HttpResponse.json(
        documents.find((document) => document.id === Number(params.id)),
      )
    }),
    http.patch(api_base_url + '/user-doc/:id', async ({ params, request }) => {
      const body = new TextDecoder().decode(await request.arrayBuffer())
      editedDetail = body.match(/name="detail"\r\n\r\n([^\r]*)/)?.[1] ?? ''
      editedFilename = body.match(/name="file"; filename="([^"]+)"/)?.[1] ?? null
      editedFilenames = Array.from(body.matchAll(/name="file"; filename="([^"]+)"/g), (match) => match[1])
      documents = documents.map((document) =>
        document.id === Number(params.id)
          ? {
              ...document,
              detail: editedDetail || '',
              document: editedFilenames.length > 1 ? 'replacement-documents.zip' : editedFilename || document.document,
              validation:
                viewerType === 'admin' || viewerType === 'system'
                  ? document.validation
                  : false,
              editedByInvestor:
                viewerType === 'admin' || viewerType === 'system'
                  ? document.editedByInvestor
                  : true,
            }
          : document,
      )
      return HttpResponse.json(
        documents.find((document) => document.id === Number(params.id)),
      )
    }),
    http.get(api_base_url + '/user-doc/download/:id', ({ params }) => {
      viewedIds.push(String(params.id))
      return HttpResponse.text('document', {
        headers: { 'Content-Type': 'application/pdf' },
      })
    }),
  )

  return {
    deletedIds,
    verifiedIds,
    viewedIds,
    loadedSections,
    failedDetails,
    getUploadedUserId: () => uploadedUserId,
    getUploadedFilenames: () => uploadedFilenames,
    getUploads: () => uploads,
    getEditedDetail: () => editedDetail,
    getEditedFilename: () => editedFilename,
    getEditedFilenames: () => editedFilenames,
  }
}

function renderProfile(selected = true) {
  if (!selected) {
    return render(
      <MemoryRouter initialEntries={['/dashboard#documents']}>
        <ProfilePage />
      </MemoryRouter>,
    )
  }

  return render(
    <MemoryRouter initialEntries={['/users/7#documents']}>
      <Routes>
        <Route path="/users/:userId" element={<ProfilePage />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('ProfilePage documents access', () => {
  it('lets an account owner upload several files as one dashboard row', async () => {
    const requests = setupProfileRequests('free', 'free', false)
    const user = userEvent.setup()
    renderProfile(false)

    await screen.findByText('کارت ملی')
    await user.type(screen.getByLabelText('موضوع مدرک'), 'مدارک مالک')
    await user.upload(screen.getByLabelText('فایل مدرک'), [
      new File(['one'], 'one.pdf', { type: 'application/pdf' }),
      new File(['two'], 'two.pdf', { type: 'application/pdf' }),
    ])
    await user.click(screen.getByRole('button', { name: 'افزودن مدرک' }))

    expect(await screen.findByText('مدارک مالک')).toBeVisible()
    expect(requests.getUploadedUserId()).toBe('7')
    expect(requests.getUploadedFilenames()).toHaveLength(2)
  })

  it('keeps files selected in separate rounds visible and lets the owner remove one before upload', async () => {
    const requests = setupProfileRequests('free', 'free', false)
    const user = userEvent.setup()
    renderProfile(false)

    await screen.findByText('کارت ملی')
    const fileInput = screen.getByLabelText('فایل مدرک')
    await user.upload(fileInput, new File(['one'], 'one.pdf', { type: 'application/pdf' }))
    await user.upload(fileInput, new File(['two'], 'two.pdf', { type: 'application/pdf' }))

    const pendingFiles = screen.getByRole('list', { name: 'فایل‌های آماده بارگذاری مدرک 1' })
    expect(within(pendingFiles).getByText('one.pdf')).toBeVisible()
    expect(within(pendingFiles).getByText('two.pdf')).toBeVisible()
    expect(requests.getUploads()).toHaveLength(0)

    await user.click(screen.getByRole('button', { name: 'حذف فایل one.pdf از مدرک 1' }))
    expect(screen.queryByText('one.pdf')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'افزودن مدرک' }))

    expect(await screen.findByText('بدون موضوع')).toBeVisible()
    expect(requests.getUploads()).toEqual([{ userId: '7', detail: '', fileCount: 1 }])
  })

  it('submits several titled documents with separate file groups', async () => {
    const requests = setupProfileRequests('admin', 'free')
    const user = userEvent.setup()
    renderProfile()

    await screen.findByText('کارت ملی')
    await user.type(screen.getByLabelText('موضوع مدرک'), 'مدرک اول')
    await user.upload(screen.getByLabelText('فایل مدرک'), [
      new File(['one'], 'one.pdf', { type: 'application/pdf' }),
      new File(['two'], 'two.pdf', { type: 'application/pdf' }),
    ])
    await user.click(screen.getByRole('button', { name: 'مدرک دیگر' }))
    await user.type(screen.getByLabelText('موضوع مدرک 2'), 'مدرک دوم')
    await user.upload(screen.getByLabelText('فایل مدرک 2'), [
      new File(['three'], 'three.pdf', { type: 'application/pdf' }),
      new File(['four'], 'four.pdf', { type: 'application/pdf' }),
    ])

    expect(requests.getUploads()).toHaveLength(0)
    expect(within(screen.getByRole('list', { name: 'فایل‌های آماده بارگذاری مدرک 2' })).getByText('four.pdf')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'افزودن مدرک' }))

    expect(await screen.findByText('مدرک اول')).toBeVisible()
    expect(screen.getByText('مدرک دوم')).toBeVisible()
    expect(requests.getUploads()).toEqual([
      { userId: '7', detail: 'مدرک اول', fileCount: 2 },
      { userId: '7', detail: 'مدرک دوم', fileCount: 2 },
    ])
  })

  it('requires files for every group and lets the user remove an empty group', async () => {
    const requests = setupProfileRequests('admin', 'free')
    const user = userEvent.setup()
    renderProfile()

    await screen.findByText('کارت ملی')
    await user.upload(screen.getByLabelText('فایل مدرک'), new File(['one'], 'one.pdf', { type: 'application/pdf' }))
    await user.click(screen.getByRole('button', { name: 'مدرک دیگر' }))
    await user.click(screen.getByRole('button', { name: 'افزودن مدرک' }))

    expect(requests.getUploads()).toHaveLength(0)
    await user.click(screen.getByRole('button', { name: 'حذف مدرک 2' }))
    await user.click(screen.getByRole('button', { name: 'افزودن مدرک' }))

    await waitFor(() => expect(requests.getUploads()).toHaveLength(1))
  })

  it('keeps only failed document groups for retry after a partial upload', async () => {
    const requests = setupProfileRequests('admin', 'free')
    requests.failedDetails.add('مدرک دوم')
    const user = userEvent.setup()
    renderProfile()

    await screen.findByText('کارت ملی')
    await user.type(screen.getByLabelText('موضوع مدرک'), 'مدرک اول')
    await user.upload(screen.getByLabelText('فایل مدرک'), new File(['one'], 'one.pdf', { type: 'application/pdf' }))
    await user.click(screen.getByRole('button', { name: 'مدرک دیگر' }))
    await user.type(screen.getByLabelText('موضوع مدرک 2'), 'مدرک دوم')
    await user.upload(screen.getByLabelText('فایل مدرک 2'), new File(['two'], 'two.pdf', { type: 'application/pdf' }))
    await user.click(screen.getByRole('button', { name: 'افزودن مدرک' }))

    expect(await screen.findByText('مدرک اول')).toBeVisible()
    expect(screen.getByText('بارگذاری آزمایشی ناموفق بود')).toBeVisible()
    expect(screen.getByLabelText('موضوع مدرک')).toHaveValue('مدرک دوم')
    expect(within(screen.getByRole('list', { name: 'فایل‌های آماده بارگذاری مدرک 1' })).getByText('two.pdf')).toBeVisible()

    requests.failedDetails.clear()
    await user.click(screen.getByRole('button', { name: 'افزودن مدرک' }))

    expect(await screen.findByText('مدرک دوم')).toBeVisible()
    expect(requests.getUploads().map((upload) => upload.detail)).toEqual([
      'مدرک اول', 'مدرک دوم', 'مدرک دوم',
    ])
  })

  it('creates one row for several files and downloads its ZIP from View', async () => {
    const requests = setupProfileRequests('admin', 'free')
    const user = userEvent.setup()
    renderProfile()

    await screen.findByText('کارت ملی')
    await user.type(screen.getByLabelText('موضوع مدرک'), 'مدارک جدید')
    await user.upload(screen.getByLabelText('فایل مدرک'), [
      new File(['one'], 'one.pdf', { type: 'application/pdf' }),
      new File(['two'], 'two.pdf', { type: 'application/pdf' }),
    ])
    await user.click(screen.getByRole('button', { name: 'افزودن مدرک' }))

    expect(await screen.findByText('مدارک جدید')).toBeVisible()
    expect(requests.getUploadedFilenames()).toHaveLength(2)
    const row = screen.getByText('مدارک جدید').closest('tr') as HTMLTableRowElement
    expect(row).not.toBeNull()
    await user.click(within(row).getByRole('button', { name: 'عملیات' }))

    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:archive')
    let downloadName = ''
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloadName = this.download
    })
    await user.click(await screen.findByRole('button', { name: /مشاهده مدرک/ }))

    await waitFor(() => expect(requests.viewedIds).toEqual(['11']))
    expect(downloadName).toBe('مدارک جدید.zip')
    expect(open).not.toHaveBeenCalled()

    await user.click(within(row).getByTitle('دریافت فایل'))
    await waitFor(() => expect(requests.viewedIds).toEqual(['11', '11']))
    expect(downloadName).toBe('مدارک جدید.zip')
  })

  it('replaces an existing row with a multiple-file selection', async () => {
    const requests = setupProfileRequests('admin', 'free')
    const user = userEvent.setup()
    renderProfile()

    await waitFor(() => expect(requests.loadedSections.size).toBe(5))
    const row = (await screen.findByText('کارت ملی')).closest('tr') as HTMLTableRowElement
    await user.click(within(row).getByRole('button', { name: 'عملیات' }))
    await user.click(await screen.findByRole('button', { name: /ویرایش مدرک/ }))
    await user.upload(screen.getByLabelText('فایل جایگزین مدرک'), [
      new File(['one'], 'one.pdf', { type: 'application/pdf' }),
      new File(['two'], 'two.pdf', { type: 'application/pdf' }),
    ])
    await user.click(screen.getByRole('button', { name: 'ذخیره تغییرات' }))

    await waitFor(() => expect(requests.getEditedFilenames()).toHaveLength(2))
    expect(screen.getByText('کارت ملی')).toBeVisible()
  })

  it('lets an administrator add and remove an investor document', async () => {
    const requests = setupProfileRequests('admin', 'free')
    const user = userEvent.setup()
    renderProfile()

    expect(await screen.findByText('کارت ملی')).toBeVisible()
    await user.type(screen.getByLabelText('موضوع مدرک'), 'فیش حقوقی')
    await user.upload(
      screen.getByLabelText('فایل مدرک'),
      new File(['document'], 'salary.pdf', { type: 'application/pdf' }),
    )
    await user.click(screen.getByRole('button', { name: 'افزودن مدرک' }))

    expect(await screen.findByText('فیش حقوقی')).toBeVisible()
    expect(requests.getUploadedUserId()).toBe('7')

    const originalDocumentRow = screen.getByText('کارت ملی').closest('tr')
    expect(originalDocumentRow).not.toBeNull()
    await user.click(
      within(originalDocumentRow as HTMLTableRowElement).getByRole('button', {
        name: 'عملیات',
      }),
    )
    await user.click(await screen.findByRole('button', { name: 'حذف' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'حذف' }))

    await waitFor(() => {
      expect(screen.queryByText('کارت ملی')).not.toBeInTheDocument()
    })
    expect(requests.deletedIds).toEqual(['10'])
  })

  it('gives system accounts the same investor-document controls', async () => {
    setupProfileRequests('system', 'tehranUni')
    renderProfile()

    expect(await screen.findByRole('button', { name: 'افزودن مدرک' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'عملیات' })).toBeVisible()
    expect(screen.getByTitle('دریافت فایل')).toBeVisible()
  })

  it.each([
    ['admin', 'admin'],
    ['system', 'system'],
    ['free', 'free'],
    ['free', 'admin'],
  ] as const)(
    'keeps document controls hidden for a %s viewing a %s account',
    async (viewerType, targetType) => {
      setupProfileRequests(viewerType, targetType)
      renderProfile()

      expect(await screen.findByText('کارت ملی')).toBeVisible()
      expect(screen.queryByRole('button', { name: 'افزودن مدرک' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'حذف' })).not.toBeInTheDocument()
      expect(screen.queryByTitle('دریافت فایل')).not.toBeInTheDocument()
    },
  )

  it('preserves document controls on an account owner’s profile', async () => {
    const requests = setupProfileRequests('free', 'free', false)
    const user = userEvent.setup()
    renderProfile(false)

    expect(await screen.findByRole('button', { name: 'افزودن مدرک' })).toBeVisible()
    await waitFor(() => expect(requests.loadedSections.size).toBe(5))
    await waitFor(() => {
      expect(screen.queryByText('...')).not.toBeInTheDocument()
    })
    await user.click(screen.getByRole('button', { name: 'عملیات' }))
    expect(await screen.findByRole('button', { name: 'حذف' })).toBeVisible()
    expect(screen.getByTitle('دریافت فایل')).toBeVisible()
    expect(screen.getByText('تاییدنشده')).toBeVisible()
  })

  it('shows the one-time edit notice on an investor dashboard', async () => {
    setupProfileRequests('free', 'free', false)
    renderProfile(false)

    expect(
      await screen.findByRole('note'),
    ).toHaveTextContent(
      'عضو گرامی، توجه داشته باشید که ویرایش هر مدرک تنها یک بار و قبل از تایید شدن آن مدرک توسط ادمین قابل‌انجام است.',
    )
  })

  it.each([
    ['verified', true, false],
    ['already edited', false, true],
  ] as const)(
    'hides the investor edit action when the document is %s',
    async (_state, validation, editedByInvestor) => {
      setupProfileRequests(
        'free',
        'free',
        false,
        validation,
        editedByInvestor,
      )
      const user = userEvent.setup()
      renderProfile(false)

      const documentRow = (await screen.findByText('کارت ملی')).closest('tr')
      expect(documentRow).not.toBeNull()
      await user.click(
        within(documentRow as HTMLTableRowElement).getByRole('button', {
          name: 'عملیات',
        }),
      )

      expect(
        screen.queryByRole('button', { name: /ویرایش مدرک/ }),
      ).not.toBeInTheDocument()
    },
  )

  it('lets an administrator verify a document and keeps verification idempotent', async () => {
    const requests = setupProfileRequests('admin', 'free')
    const user = userEvent.setup()
    renderProfile()

    expect(await screen.findByText('تاییدنشده')).toBeVisible()
    await user.type(screen.getByLabelText('موضوع مدرک'), 'مدرک مدیر')
    await user.upload(
      screen.getByLabelText('فایل مدرک'),
      new File(['document'], 'admin.pdf', { type: 'application/pdf' }),
    )
    await user.click(screen.getByRole('button', { name: 'افزودن مدرک' }))
    expect(await screen.findByText('مدرک مدیر')).toBeVisible()
    const documentRow = screen.getByText('کارت ملی').closest('tr')
    expect(documentRow).not.toBeNull()
    await user.click(
      within(documentRow as HTMLTableRowElement).getByRole('button', {
        name: 'عملیات',
      }),
    )
    await user.click(await screen.findByRole('button', { name: /تایید مدرک/ }))

    const refreshedDocumentRow = (await screen.findByText('کارت ملی')).closest('tr')
    expect(
      within(refreshedDocumentRow as HTMLTableRowElement).getByText('تاییدشده'),
    ).toBeVisible()
    expect(requests.verifiedIds).toEqual(['10'])

    const verifiedRow = screen.getByText('کارت ملی').closest('tr')
    await user.click(
      within(verifiedRow as HTMLTableRowElement).getByRole('button', {
        name: 'عملیات',
      }),
    )
    await user.click(await screen.findByRole('button', { name: /تایید مدرک/ }))
    expect(requests.verifiedIds).toEqual(['10'])
  })

  it('lets an administrator view and edit an investor document', async () => {
    const requests = setupProfileRequests('admin', 'free')
    const user = userEvent.setup()
    renderProfile()

    await waitFor(() => expect(requests.loadedSections.size).toBe(5))
    const documentRow = (await screen.findByText('کارت ملی')).closest('tr')
    expect(documentRow).not.toBeNull()
    await user.click(
      within(documentRow as HTMLTableRowElement).getByRole('button', {
        name: 'عملیات',
      }),
    )
    const viewButton = await screen.findByRole('button', {
      name: /مشاهده مدرک/,
    })
    const createObjectURL = vi
      .spyOn(URL, 'createObjectURL')
      .mockReturnValue('blob:document')
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    await user.click(viewButton)

    await waitFor(() => {
      expect(requests.viewedIds).toEqual(['10'])
      expect(createObjectURL).toHaveBeenCalledOnce()
      expect(open).toHaveBeenCalledWith('blob:document', '_blank')
    })

    await user.click(
      within(documentRow as HTMLTableRowElement).getByRole('button', {
        name: 'عملیات',
      }),
    )
    await user.click(
      await screen.findByRole('button', { name: /ویرایش مدرک/ }),
    )
    expect(screen.getByRole('heading', { name: 'ویرایش مدرک' })).toBeVisible()
    const title = screen.getByLabelText('عنوان مدرک')
    expect(title).toHaveValue('کارت ملی')
    await user.clear(title)
    await user.type(title, 'شناسنامه')
    const fileInput = screen.getByLabelText('فایل جایگزین مدرک')
    await user.upload(
      fileInput,
      new File(['replacement'], 'birth-certificate.pdf', {
        type: 'application/pdf',
      }),
    )
    expect((fileInput as HTMLInputElement).files?.[0]?.name).toBe(
      'birth-certificate.pdf',
    )
    await user.click(screen.getByRole('button', { name: 'ذخیره تغییرات' }))

    expect(await screen.findByText('شناسنامه')).toBeVisible()
    expect(requests.getEditedDetail()).toBe('شناسنامه')
    expect(requests.getEditedFilename()).not.toBeNull()
  })

  it('allows one unverified dashboard edit and then removes the edit action', async () => {
    const requests = setupProfileRequests('free', 'free', false)
    const user = userEvent.setup()
    renderProfile(false)

    expect(await screen.findByText('تاییدنشده')).toBeVisible()
    await waitFor(() => expect(requests.loadedSections.size).toBe(5))
    await waitFor(() => {
      expect(screen.queryByText('...')).not.toBeInTheDocument()
    })
    const documentRow = screen.getByText('کارت ملی').closest('tr')
    expect(documentRow).not.toBeNull()
    await user.click(
      within(documentRow as HTMLTableRowElement).getByRole('button', {
        name: 'عملیات',
      }),
    )
    expect(
      await screen.findByRole('button', { name: /مشاهده مدرک/ }),
    ).toBeVisible()
    expect(screen.getByRole('button', { name: /ویرایش مدرک/ })).toBeVisible()
    expect(screen.queryByRole('button', { name: /تایید مدرک/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'حذف' })).toBeVisible()

    await user.click(screen.getByRole('button', { name: /ویرایش مدرک/ }))
    const title = screen.getByLabelText('عنوان مدرک')
    await user.clear(title)
    await user.type(title, 'مدرک ویرایش‌شده')
    await user.click(screen.getByRole('button', { name: 'ذخیره تغییرات' }))

    expect(await screen.findByText('مدرک ویرایش‌شده')).toBeVisible()
    expect(screen.getByText('تاییدنشده')).toBeVisible()
    expect(requests.getEditedDetail()).toBe('مدرک ویرایش‌شده')
    expect(requests.getEditedFilename()).toBeNull()

    const editedDocumentRow = screen.getByText('مدرک ویرایش‌شده').closest('tr')
    expect(editedDocumentRow).not.toBeNull()
    await user.click(
      within(editedDocumentRow as HTMLTableRowElement).getByRole('button', {
        name: 'عملیات',
      }),
    )
    expect(
      screen.queryByRole('button', { name: /ویرایش مدرک/ }),
    ).not.toBeInTheDocument()
  })

  it('shows document actions without verification on an administrator dashboard', async () => {
    const requests = setupProfileRequests('admin', 'admin', false, true, true)
    const user = userEvent.setup()
    renderProfile(false)

    await waitFor(() => expect(requests.loadedSections.size).toBe(5))
    await waitFor(() => {
      expect(screen.queryByText('...')).not.toBeInTheDocument()
    })
    const documentRow = (await screen.findByText('کارت ملی')).closest('tr')
    expect(documentRow).not.toBeNull()
    await user.click(
      within(documentRow as HTMLTableRowElement).getByRole('button', {
        name: 'عملیات',
      }),
    )

    expect(
      await screen.findByRole('button', { name: /مشاهده مدرک/ }),
    ).toBeVisible()
    expect(screen.getByRole('button', { name: /ویرایش مدرک/ })).toBeVisible()
    expect(screen.getByRole('button', { name: 'حذف' })).toBeVisible()
    expect(screen.queryByRole('note')).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /تایید مدرک/ }),
    ).not.toBeInTheDocument()
  })
})
