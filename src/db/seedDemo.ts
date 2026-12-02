// Демо-дані для показу (T-17): правдоподібні заявки в усіх станах, дати - від сьогодні.
// Запуск: npm run seed:demo (окрема база data/demo/, див. config.ts), потім npm run demo.
// Кожен запуск стирає попередні демо-заявки, тож демо завжди починається з того самого стану.
// Номери заявок і телефони, які згадує сценарій demo.md, - у DEMO_LOOKUP.
import fs from 'node:fs'
import { pathToFileURL } from 'node:url'
import { config } from '../config.ts'
import { addDays, isWorkday, todayKyiv } from '../utils/dates.ts'
import { now } from '../utils/clock.ts'
import { getDb, initDb, transaction } from './connect.ts'
import { seedUsers } from './seed.ts'

/** Заявки, які сценарій демо шукає на сторінці статусу (номер, телефон як його введе клієнт). */
export const DEMO_LOOKUP = [
  { number: 1, phone: '067 111 22 33', statusText: /^Прийнята$/ },
  { number: 5, phone: '067 555 66 77', statusText: /^Призначено огляд на \d\d\.\d\d\.\d{4}$/ },
  { number: 9, phone: '067 999 00 11', statusText: /^Огляд проведено$/ },
  { number: 11, phone: '050 222 33 44', statusText: /^Скасована$/ },
] as const

function shiftToWorkday(ymd: string, step: 1 | -1): string {
  let day = ymd
  while (!isWorkday(day)) day = addDays(day, step)
  return day
}

type DemoRow = Record<string, string | number | null>

function demoRows(): DemoRow[] {
  const at = now().getTime()
  const ago = (hours: number) => new Date(at - hours * 3600_000).toISOString()

  // «Сьогодні» для оглядів - найближчий робочий день, щоб інспектор одразу бачив свій список
  const day0 = shiftToWorkday(todayKyiv(), 1)
  const day1 = shiftToWorkday(addDays(day0, 1), 1)
  const day3 = shiftToWorkday(addDays(day0, 3), 1)
  const before = shiftToWorkday(addDays(todayKyiv(), -1), -1)

  const ids = Object.fromEntries(
    (getDb().prepare('SELECT login, id FROM users').all() as { login: string; id: number }[]).map((u) => [u.login, u.id]),
  )
  const base = { roof_type_other: null, is_urgent: 0, created_by_user_id: null, status: 'new' }
  const assigned = (inspector: string, date: string) => ({ status: 'assigned', inspector_id: ids[inspector]!, inspection_date: date })
  const inspected = (inspector: string, needsRepair: 0 | 1, comment: string | null) => ({
    status: 'inspected',
    inspector_id: ids[inspector]!,
    inspection_date: before,
    needs_repair: needsRepair,
    result_comment: comment,
    result_at: `${before}T11:00:00.000Z`,
  })

  return [
    // 1. Нова, термінова - клієнтка щойно подала заявку з сайту
    { ...base, client_name: 'Ольга Мельник', phone: '+380671112233', address: 'Ірпінь, вул. Садова, 14',
      roof_type: 'metal_tile', description: 'Після зливи тече над вітальнею, капає зі стелі біля люстри.',
      desired_date: day1, is_urgent: 1, created_at: ago(2) },
    // 2. Нова, склад
    { ...base, client_name: 'Петро Бондар', phone: '+380502223344', address: 'Бровари, вул. Гагаріна, 7 (склад)',
      roof_type: 'flat_soft', description: 'На плоскому даху складу стоїть вода після дощу, біля водостоку тріщини.',
      desired_date: day3, created_at: ago(26) },
    // 3. Огляд не відбувся - повернулася диспетчеру як нова
    { ...base, client_name: 'Ірина Савчук', phone: '+380633334455', address: 'Київ, вул. Лесі Українки, 21',
      roof_type: 'slate', description: 'Після сильного вітру зсунулося кілька листів шиферу.',
      desired_date: before, created_at: ago(72),
      missed_comment: 'Ворота були зачинені, клієнтка не відповідала на дзвінок.', missed_at: `${before}T10:00:00.000Z` },
    // 4. Нова, внесена диспетчером за дзвінком
    { ...base, client_name: 'Микола Ткаченко', phone: '+380964445566', address: 'Вишневе, вул. Святошинська, 3',
      roof_type: 'other', roof_type_other: 'Глиняна черепиця', description: 'Подзвонив: після граду розбито кілька черепиць над ганком.',
      desired_date: day1, created_by_user_id: ids.dispatcher!, created_at: ago(1) },
    // 5–8. Призначені: інспектору 1 два огляди сьогодні (один терміновий) і один завтра, інспектору 2 - один сьогодні
    { ...base, ...assigned('inspector1', day0), client_name: 'Андрій Коваль', phone: '+380675556677',
      address: 'Київ, просп. Перемоги, 40', roof_type: 'bitumen_tile', description: 'Протікає в куті спальні на мансарді.',
      desired_date: day0, is_urgent: 1, created_at: ago(24) },
    { ...base, ...assigned('inspector1', day0), client_name: 'Світлана Гриценко', phone: '+380506667788',
      address: 'Буча, вул. Енергетиків, 9', roof_type: 'profiled_sheet', description: 'Вітром відірвало край листа профнастилу.',
      desired_date: day0, created_at: ago(48) },
    { ...base, ...assigned('inspector2', day0), client_name: 'Олег Романенко', phone: '+380637778899',
      address: 'Київ, вул. Здолбунівська, 5', roof_type: 'metal_tile', description: 'Темні плями на стелі під дахом, можливо конденсат.',
      desired_date: day0, created_at: ago(50) },
    { ...base, ...assigned('inspector1', day1), client_name: 'Тетяна Лисенко', phone: '+380938889900',
      address: 'Ірпінь, вул. Університетська, 2', roof_type: 'slate', description: 'Мох і тріщини на шифері, хочемо оцінити стан даху.',
      desired_date: day1, created_at: ago(30) },
    // 9. Огляд проведено: потрібен ремонт
    { ...base, ...inspected('inspector2', 1, 'Пошкоджено примикання до димаря, тріснули 2 листи шиферу. Потрібна заміна листів і герметизація примикання.'),
      client_name: 'Василь Мороз', phone: '+380679990011', address: 'Гостомель, вул. Леха Качинського, 6',
      roof_type: 'slate', description: 'Тече біля димоходу під час дощу.', desired_date: before, created_at: ago(120) },
    // 10. Огляд проведено: ремонт не потрібен, результат виправив диспетчер
    { ...base, ...inspected('inspector3', 0, 'Покрівля в нормальному стані, течі немає. Плями на стелі - від старої протічки, вже сухі.'),
      result_corrected_at: `${before}T14:00:00.000Z`, client_name: 'Наталія Кравець', phone: '+380500001122',
      address: 'Київ, вул. Борщагівська, 12', roof_type: 'metal_tile', description: 'На стелі зʼявились плями, боїмося протічки.',
      desired_date: before, created_at: ago(110) },
    // 11. Скасована диспетчером: дубль заявки № 2
    { ...base, status: 'cancelled', cancelled_by: 'dispatcher', cancel_reason: 'Дубль заявки № 2', cancelled_at: ago(24),
      client_name: 'Петро Бондар', phone: '+380502223344', address: 'Бровари, вул. Гагаріна, 7',
      roof_type: 'flat_soft', description: 'Вода на даху складу.', desired_date: day3, created_at: ago(25) },
    // 12. Скасована клієнткою
    { ...base, status: 'cancelled', cancelled_by: 'client', cancelled_at: ago(30),
      client_name: 'Юлія Остапенко', phone: '+380661234567', address: 'Київ, вул. Мишуги, 8',
      roof_type: 'bitumen_tile', description: 'Хотіли огляд перед продажем будинку.', desired_date: day3, created_at: ago(50) },
  ]
}

/** Стирає заявки й фото і вносить демо-заявки (номери з 1). Акаунти працівників мають уже бути. */
export function seedDemo(): number {
  const rows = demoRows()
  transaction(() => {
    const db = getDb()
    db.exec("DELETE FROM photos; DELETE FROM requests; DELETE FROM sqlite_sequence WHERE name = 'requests';")
    for (const row of rows) {
      const cols = Object.keys(row)
      db.prepare(`INSERT INTO requests (${cols.join(', ')}, consent) VALUES (${cols.map(() => '?').join(', ')}, 1)`).run(
        ...Object.values(row),
      )
    }
  })
  return rows.length
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  // Демо стирає заявки, тож працює лише з окремою демо-базою (прапорець --demo у npm run seed:demo)
  if (!config.demo) {
    console.error('Демо-дані записуються лише в окрему демо-базу: запустіть npm run seed:demo')
    process.exit(1)
  }
  initDb(config.dbFile)
  await seedUsers()
  fs.rmSync(config.uploadsDir, { recursive: true, force: true })
  const count = seedDemo()
  console.log(`Демо готове: ${count} заявок у ${config.dataDir}. Запуск: npm run demo`)
}
