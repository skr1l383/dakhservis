import fs from 'node:fs'
import path from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import request from 'supertest'
import type { Express } from 'express'
import { config } from '../src/config.ts'
import { getDb } from '../src/db/connect.ts'
import { MINIMAL_JPEG, MINIMAL_PNG } from './fixtures.ts'
import { createTestApp, loginAs, setNow } from './helpers.ts'

let app: Express

// Вівторок 01.12.2026, 10:00 за Києвом: завтра - середа 02.12, +30 днів - четвер 31.12
beforeEach(async () => {
  app = await createTestApp()
  setNow('2026-12-01T10:00:00+02:00')
})

interface UploadFile {
  name: string
  bytes: Buffer
  type: string
}

const validForm = (): Record<string, string> => ({
  clientName: 'Іван Петренко',
  phone: '067 123 45 67',
  address: 'Київ, вул. Садова, 1',
  roofType: 'slate',
  description: 'Тече над кухнею після дощу',
  desiredDate: '2026-12-03',
  consent: 'on',
})

function submit(fields: Record<string, string>, files: UploadFile[] = []) {
  const req = request(app).post('/api/requests')
  for (const [key, value] of Object.entries(fields)) req.field(key, value)
  for (const file of files) req.attach('photos', file.bytes, { filename: file.name, contentType: file.type })
  return req
}

const jpeg = (name = 'roof.jpg'): UploadFile => ({ name, bytes: MINIMAL_JPEG, type: 'image/jpeg' })
const png = (name = 'roof.png'): UploadFile => ({ name, bytes: MINIMAL_PNG, type: 'image/png' })

type Row = Record<string, unknown>
const requests = () => getDb().prepare('SELECT * FROM requests').all() as Row[]
const photos = () => getDb().prepare('SELECT * FROM photos ORDER BY created_at, id').all() as Row[]
const storedFiles = () => (fs.existsSync(config.uploadsDir) ? fs.readdirSync(config.uploadsDir) : [])
const fieldsOf = (res: request.Response) => res.body.error.details.map((d: { field: string }) => d.field)
const messageFor = (res: request.Response, field: string) =>
  res.body.error.details.find((d: { field: string }) => d.field === field)?.message as string

describe('US-1: клієнт створює заявку', () => {
  it('AC-1.1: правильно заповнена форма → 201, номер заявки, статус «Нова»', async () => {
    const res = await submit(validForm())

    expect(res.status).toBe(201)
    expect(res.body.data).toEqual({ number: expect.any(Number) })

    const [row] = requests()
    expect(row).toMatchObject({
      id: res.body.data.number,
      client_name: 'Іван Петренко',
      phone: '+380671234567',
      address: 'Київ, вул. Садова, 1',
      roof_type: 'slate',
      roof_type_other: null,
      description: 'Тече над кухнею після дощу',
      desired_date: '2026-12-03',
      is_urgent: 0,
      consent: 1,
      status: 'new',
      created_by_user_id: null,
      inspector_id: null,
      created_at: '2026-12-01T08:00:00.000Z',
    })
  })

  it('AC-1.1: нова заявка одразу з\'являється в списку диспетчера як «Нова»', async () => {
    const res = await submit(validForm())
    const dispatcher = await loginAs(app, 'dispatcher')
    const list = await dispatcher.get('/api/dispatcher/requests')
    expect(list.body.data).toEqual([
      expect.objectContaining({ id: res.body.data.number, status: 'new', phone: '+380671234567' }),
    ])
  })

  it('AC-1.1: кожна заявка отримує свій номер', async () => {
    const first = await submit(validForm())
    const second = await submit(validForm())
    expect(second.body.data.number).not.toBe(first.body.data.number)
  })

  it('AC-1.1: пробіли на початку і в кінці полів прибираються', async () => {
    await submit({ ...validForm(), clientName: '  Іван  ', address: '  Київ  ' })
    expect(requests()[0]).toMatchObject({ client_name: 'Іван', address: 'Київ' })
  })

  it('AC-1.2: порожня форма → 400 з усіма обов\'язковими полями разом, заявка не створена', async () => {
    const empty = Object.fromEntries(Object.keys(validForm()).map((key) => [key, '']))
    const res = await submit(empty)

    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('VALIDATION')
    expect(fieldsOf(res)).toEqual([
      'clientName',
      'phone',
      'address',
      'roofType',
      'description',
      'desiredDate',
      'consent',
    ])
    expect(requests()).toHaveLength(0)
  })

  it.each(['clientName', 'phone', 'address', 'roofType', 'description', 'desiredDate'])(
    'AC-1.2: без поля %s → 400 лише з цим полем',
    async (field) => {
      const form = validForm()
      delete form[field]
      const res = await submit(form)
      expect(res.status).toBe(400)
      expect(fieldsOf(res)).toEqual([field])
    },
  )

  it('AC-1.2: поле лише з пробілів вважається незаповненим', async () => {
    const res = await submit({ ...validForm(), description: '   ' })
    expect(fieldsOf(res)).toEqual(['description'])
  })

  it('AC-1.2: тип даху не зі списку → 400 з полем roofType', async () => {
    const res = await submit({ ...validForm(), roofType: 'straw' })
    expect(res.status).toBe(400)
    expect(fieldsOf(res)).toEqual(['roofType'])
  })

  it('AC-1.12: дуже довгий «телефон» → підказка з прикладом номера, а не «задовго»', async () => {
    const res = await submit({ ...validForm(), phone: '0'.repeat(200) })
    expect(fieldsOf(res)).toEqual(['phone'])
    expect(messageFor(res, 'phone')).toContain('+380671234567')
  })

  it('AC-1.2: поле, надіслане двічі, вважається незаповненим, а не ламає сервер', async () => {
    const res = await request(app)
      .post('/api/requests')
      .send({ ...validForm(), clientName: ['Іван', 'Петро'] })
    expect(res.status).toBe(400)
    expect(fieldsOf(res)).toEqual(['clientName'])
  })

  it('AC-1.2: задовгий опис → 400 з полем description', async () => {
    const res = await submit({ ...validForm(), description: 'а'.repeat(2001) })
    expect(fieldsOf(res)).toEqual(['description'])
  })

  it('AC-1.3: без галочки згоди → 400 з полем consent, заявка не створена', async () => {
    const form = validForm()
    delete form.consent
    const res = await submit(form)

    expect(res.status).toBe(400)
    expect(fieldsOf(res)).toEqual(['consent'])
    expect(messageFor(res, 'consent')).toMatch(/згод/)
    expect(requests()).toHaveLength(0)
  })

  it('AC-1.3: consent=false теж не дає подати заявку', async () => {
    const res = await submit({ ...validForm(), consent: 'false' })
    expect(fieldsOf(res)).toEqual(['consent'])
  })

  it('AC-1.4: тип «інше» без уточнення → 400 з полем roofTypeOther', async () => {
    const res = await submit({ ...validForm(), roofType: 'other' })
    expect(res.status).toBe(400)
    expect(fieldsOf(res)).toEqual(['roofTypeOther'])
    expect(requests()).toHaveLength(0)
  })

  it('AC-1.4: тип «інше» з уточненням зберігається разом з текстом', async () => {
    const res = await submit({ ...validForm(), roofType: 'other', roofTypeOther: 'Черепиця глиняна' })
    expect(res.status).toBe(201)
    expect(requests()[0]).toMatchObject({ roof_type: 'other', roof_type_other: 'Черепиця глиняна' })
  })

  it('AC-1.4: уточнення для типу зі списку не зберігається', async () => {
    await submit({ ...validForm(), roofType: 'slate', roofTypeOther: 'щось' })
    expect(requests()[0]).toMatchObject({ roof_type: 'slate', roof_type_other: null })
  })

  it('AC-1.5: дата сьогодні → 400 з полем desiredDate «найраніше завтра»', async () => {
    const res = await submit({ ...validForm(), desiredDate: '2026-12-01' })
    expect(res.status).toBe(400)
    expect(fieldsOf(res)).toEqual(['desiredDate'])
    expect(messageFor(res, 'desiredDate')).toMatch(/завтра/)
  })

  it('AC-1.5: дата в минулому → 400 з полем desiredDate', async () => {
    const res = await submit({ ...validForm(), desiredDate: '2026-11-27' })
    expect(fieldsOf(res)).toEqual(['desiredDate'])
    expect(messageFor(res, 'desiredDate')).toMatch(/завтра/)
  })

  it('AC-1.5: завтра можна', async () => {
    const res = await submit({ ...validForm(), desiredDate: '2026-12-02' })
    expect(res.status).toBe(201)
  })

  it('AC-1.6: рівно 30 днів наперед можна', async () => {
    const res = await submit({ ...validForm(), desiredDate: '2026-12-31' })
    expect(res.status).toBe(201)
  })

  it('AC-1.6: 31 день наперед → 400 «не далі ніж на 30 днів»', async () => {
    const res = await submit({ ...validForm(), desiredDate: '2027-01-01' })
    expect(res.status).toBe(400)
    expect(fieldsOf(res)).toEqual(['desiredDate'])
    expect(messageFor(res, 'desiredDate')).toMatch(/30 днів/)
  })

  it.each(['2026-12-05', '2026-12-06'])('AC-1.7: вихідний %s → 400 «лише робочий день»', async (date) => {
    const res = await submit({ ...validForm(), desiredDate: date })
    expect(res.status).toBe(400)
    expect(fieldsOf(res)).toEqual(['desiredDate'])
    expect(messageFor(res, 'desiredDate')).toMatch(/робочий день/)
  })

  it('AC-1.7: неіснуюча дата → 400 з полем desiredDate', async () => {
    const res = await submit({ ...validForm(), desiredDate: '2026-02-30' })
    expect(fieldsOf(res)).toEqual(['desiredDate'])
  })

  it('AC-1.8: 5 фото JPEG і PNG → заявка створюється разом з фото', async () => {
    const res = await submit(validForm(), [jpeg('1.jpg'), png('2.png'), jpeg('3.jpg'), png('4.png'), jpeg('5.jpg')])

    expect(res.status).toBe(201)
    const saved = photos()
    expect(saved).toHaveLength(5)
    for (const photo of saved) {
      expect(photo).toMatchObject({ request_id: res.body.data.number, kind: 'request' })
      expect(fs.existsSync(path.join(config.uploadsDir, String(photo.id)))).toBe(true)
    }
    expect(saved.map((p) => p.mime).sort()).toEqual(['image/jpeg', 'image/jpeg', 'image/jpeg', 'image/png', 'image/png'])
  })

  it('AC-1.8: диспетчер відкриває фото клієнта, яке зберіглося', async () => {
    await submit(validForm(), [png()])
    const [photo] = photos()
    const dispatcher = await loginAs(app, 'dispatcher')
    const res = await dispatcher.get(`/api/photos/${String(photo!.id)}`)
    expect(res.status).toBe(200)
    expect(res.headers['content-type']).toMatch(/image\/png/)
  })

  it('AC-1.9: 6 фото → 400 з полем photos, нічого не збережено', async () => {
    const res = await submit(validForm(), Array.from({ length: 6 }, (_, i) => jpeg(`${i}.jpg`)))

    expect(res.status).toBe(400)
    expect(fieldsOf(res)).toEqual(['photos'])
    expect(messageFor(res, 'photos')).toMatch(/5/)
    expect(requests()).toHaveLength(0)
    expect(storedFiles()).toHaveLength(0)
  })

  it('AC-1.9: фото більше 10 МБ → 400 з полем photos, нічого не збережено', async () => {
    const big = Buffer.alloc(10 * 1024 * 1024 + 1)
    MINIMAL_JPEG.copy(big, 0)
    const res = await submit(validForm(), [{ name: 'big.jpg', bytes: big, type: 'image/jpeg' }])

    expect(res.status).toBe(400)
    expect(fieldsOf(res)).toEqual(['photos'])
    expect(messageFor(res, 'photos')).toMatch(/10 МБ/)
    expect(requests()).toHaveLength(0)
    expect(storedFiles()).toHaveLength(0)
  })

  it('AC-1.9: фото рівно 10 МБ ще можна', async () => {
    const exact = Buffer.alloc(10 * 1024 * 1024)
    MINIMAL_JPEG.copy(exact, 0)
    const res = await submit(validForm(), [{ name: 'exact.jpg', bytes: exact, type: 'image/jpeg' }])
    expect(res.status).toBe(201)
  })

  it('AC-1.9: PDF з розширенням .jpg → 400, у повідомленні назва файлу', async () => {
    const pdf = Buffer.from('%PDF-1.4 not an image')
    const res = await submit(validForm(), [jpeg('good.jpg'), { name: 'scan.jpg', bytes: pdf, type: 'image/jpeg' }])

    expect(res.status).toBe(400)
    expect(fieldsOf(res)).toEqual(['photos'])
    expect(messageFor(res, 'photos')).toContain('scan.jpg')
    expect(requests()).toHaveLength(0)
    expect(storedFiles()).toHaveLength(0)
  })

  it('AC-1.9: помилка фото показується разом з помилками інших полів', async () => {
    const pdf = Buffer.from('%PDF-1.4')
    const form = validForm()
    delete form.address
    const res = await submit(form, [{ name: 'doc.pdf', bytes: pdf, type: 'application/pdf' }])
    expect(fieldsOf(res)).toEqual(['address', 'photos'])
  })

  it.each(['on', 'true', '1'])('AC-1.10: позначка «тече» (%s) робить заявку терміновою', async (value) => {
    await submit({ ...validForm(), isUrgent: value })
    expect(requests()[0]).toMatchObject({ is_urgent: 1 })
  })

  it('AC-1.10: без позначки «тече» заявка звичайна', async () => {
    await submit(validForm())
    expect(requests()[0]).toMatchObject({ is_urgent: 0 })
  })

  it('AC-1.11: без жодного фото заявка створюється', async () => {
    const res = await submit(validForm())
    expect(res.status).toBe(201)
    expect(photos()).toHaveLength(0)
  })

  it.each(['12345', '067abc4567', '+1 202 555 0123', '380671234567'])(
    'AC-1.12: телефон «%s» → 400 з полем phone і прикладом правильного номера',
    async (phone) => {
      const res = await submit({ ...validForm(), phone })
      expect(res.status).toBe(400)
      expect(fieldsOf(res)).toEqual(['phone'])
      expect(messageFor(res, 'phone')).toContain('+380671234567')
      expect(requests()).toHaveLength(0)
    },
  )

  it.each(['+380671234567', '0671234567', '+38 (067) 123-45-67', '067-123-45-67'])(
    'AC-1.12: телефон «%s» приймається і зберігається як +380671234567',
    async (phone) => {
      const res = await submit({ ...validForm(), phone })
      expect(res.status).toBe(201)
      expect(requests()[0]).toMatchObject({ phone: '+380671234567' })
    },
  )

  it('AC-1.1: заявку можна надіслати і як JSON без фото', async () => {
    const res = await request(app)
      .post('/api/requests')
      .send({ ...validForm(), consent: true, isUrgent: true })
    expect(res.status).toBe(201)
    expect(requests()[0]).toMatchObject({ is_urgent: 1 })
  })
})
