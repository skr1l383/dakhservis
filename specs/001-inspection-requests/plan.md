# План: заявки на огляд даху

Як будуємо те, що описано в [spec.md](spec.md). Структура коду і причини вибору в [ADR-001](adr/001-code-structure.md).

## Модель даних

### users - працівники

| Поле | Тип | Примітка |
|---|---|---|
| id | ціле | |
| login | текст, унікальний | |
| password_hash | текст | scrypt із сіллю |
| role | текст | `dispatcher` або `inspector` |
| name | текст | показується диспетчеру у виборі інспектора |

Акаунти створює `npm run seed`: 1 диспетчер і 3 інспектори (US-12, відповідь 28).

### sessions - входи працівників

| Поле | Тип | Примітка |
|---|---|---|
| token_hash | текст | sha256 від токена з cookie `ds_session` |
| user_id | ціле | |
| expires_at | текст | 12 годин після входу |

### requests - заявки

| Поле | Тип | Примітка |
|---|---|---|
| id | ціле | це і є номер заявки для клієнта |
| client_name, address, description | текст | обов'язкові |
| phone | текст | у вигляді +380XXXXXXXXX (AC-1.12, AC-2.6) |
| roof_type | текст | `metal_tile`, `profiled_sheet`, `bitumen_tile`, `slate`, `flat_soft`, `other` |
| roof_type_other | текст | обов'язковий, якщо `other` (AC-1.4) |
| desired_date | текст `YYYY-MM-DD` | |
| is_urgent | 0/1 | позначка «тече» |
| consent | 0/1 | завжди 1, без згоди заявку не створити |
| created_by_user_id | ціле або порожньо | порожньо, якщо подав клієнт |
| created_at | текст ISO | для сортування «від найстаріших» |
| status | текст | `new`, `assigned`, `inspected`, `cancelled` |
| inspector_id, inspection_date | | є лише в `assigned` і `inspected` |
| missed_comment, missed_at | | позначка «огляд не відбувся» (US-10) |
| cancelled_by | текст | `client` або `dispatcher` |
| cancel_reason, cancelled_at | | причина обов'язкова лише для диспетчера |
| needs_repair | 0/1 | висновок огляду |
| result_comment, result_at, result_corrected_at | | `result_corrected_at` бачить лише диспетчер (Р-7) |

### photos - фото

| Поле | Тип | Примітка |
|---|---|---|
| id | текст | випадковий, він же ім'я файлу в `data/uploads/` |
| request_id | ціле | |
| kind | текст | `request` (від клієнта, до 5) або `result` (від інспектора, до 10) |
| mime | текст | `image/jpeg` або `image/png`, перевіряємо за першими байтами файлу |
| size | ціле | до 10 МБ |

## Статуси

```mermaid
stateDiagram-v2
    [*] --> new: клієнт або диспетчер створює
    new --> assigned: диспетчер призначає
    assigned --> assigned: диспетчер перепризначає
    assigned --> inspected: інспектор вносить результат
    assigned --> new: інспектор, «огляд не відбувся»
    new --> cancelled: клієнт / диспетчер з причиною
    assigned --> cancelled: клієнт / диспетчер з причиною
    inspected --> inspected: диспетчер виправляє результат
    inspected --> [*]
    cancelled --> [*]
```

Перехід, якого немає на схемі, повертає 409 `WRONG_STATUS`.

Що бачить клієнт:

| status | Клієнт бачить |
|---|---|
| new | «Прийнята» |
| assigned | «Призначено огляд на ДД.ММ.РРРР» |
| inspected | «Огляд проведено» + висновок + коментар |
| cancelled | «Скасована» + причина, якщо скасував диспетчер |

## Дати

- «Сьогодні» рахується в часовому поясі Europe/Kyiv. Застосунок бере час з `src/utils/clock.ts`, тести підставляють фіксовану дату.
- Бажана дата клієнта: від завтра до сьогодні + 30 днів включно, пн–пт (AC-1.5 – AC-1.7). Перевірки йдуть у такому порядку: сьогодні або минуле → далі ніж 30 днів → субота чи неділя, і клієнт бачить одне повідомлення, перше, що спрацювало.
- Дата огляду від диспетчера: від сьогодні, пн–пт, без верхньої межі (AC-6.6).
- Ліміт: на одного інспектора на одну дату не більше 4 заявок у статусах `assigned` і `inspected` (AC-6.3). Під час перепризначення сама заявка не рахується.

## API

Усі відповіді JSON: успіх `{ "data": ... }`, помилка `{ "error": { "code", "message", "details" } }`.

| Код | Коли |
|---|---|
| 400 `VALIDATION` | поле не пройшло перевірку; `details: [{ field, message }]` |
| 401 `UNAUTHORIZED` | не увійшов або неправильний логін чи пароль |
| 403 `FORBIDDEN` | увійшов, але роль не та |
| 404 `NOT_FOUND` | заявки немає, вона чужа або номер і телефон не збігаються |
| 409 `WRONG_STATUS` | дія не дозволена в поточному статусі |
| 409 `INSPECTOR_DAY_FULL` | в інспектора вже 4 огляди на цю дату |

### Клієнт (без входу)

| Метод і шлях | Що робить | AC |
|---|---|---|
| POST /api/requests | створити заявку, multipart: поля + `photos` (до 5) | AC-1.1 – AC-1.12 |
| POST /api/requests/status | `{ number, phone }` → статус для клієнта | AC-2.1 – AC-2.6, AC-10.4, AC-11.2 |
| POST /api/requests/cancel | `{ number, phone }` → скасувати | AC-3.1, AC-3.2 |

Номер і телефон ідуть у тілі запиту, а не в адресі, щоб телефон не потрапляв у журнали сервера.

#### Поля заявки

Однакові для POST /api/requests (клієнт) і POST /api/dispatcher/requests (диспетчер, T-07). Відповідь: 201 `{ "data": { "number": 17 } }`. Усі помилки полів приходять разом в одному 400, щоб клієнт виправив усе за раз (AC-1.2). Виняток: коли фото забагато або котресь більше 10 МБ, сервер перериває завантаження одразу, щоб не тримати в пам'яті зайві мегабайти, і тоді в відповіді лише помилка `photos`.

| Поле | Обов'язкове | Правило | AC |
|---|---|---|---|
| `clientName` | так | до 100 символів | AC-1.2 |
| `phone` | так | `+380` і 9 цифр або `0` і 9 цифр; пробіли, дужки, дефіси ігноруються; зберігається як `+380XXXXXXXXX` | AC-1.12 |
| `address` | так | до 300 символів | AC-1.2 |
| `roofType` | так | одне зі значень `roof_type` з моделі даних | AC-1.2 |
| `roofTypeOther` | якщо `roofType = other` | до 100 символів; для інших типів не зберігається | AC-1.4 |
| `description` | так | до 2000 символів | AC-1.2 |
| `desiredDate` | так | `YYYY-MM-DD`, правило з розділу «Дати» | AC-1.5 – AC-1.7 |
| `isUrgent` | ні | `true`, `on` або `1` означає «тече» | AC-1.10 |
| `consent` | так | `true`, `on` або `1`, інакше заявку не створено | AC-1.3 |
| `photos` | ні | до 5 файлів, кожен до 10 МБ, JPEG або PNG за першими байтами файлу | AC-1.8, AC-1.9, AC-1.11 |

#### Статус для клієнта

POST /api/requests/status, тіло `{ "number": "17", "phone": "067 123 45 67" }`.

- `number` можна ввести як `17`, `№17` чи `№ 17`. Порожній або не число дає 400 з полем `number`.
- `phone` порівнюється за цифрами (той самий запис `+380XXXXXXXXX`, що й під час створення, AC-2.6). Порожній або не український номер дає 400 з полем `phone`.
- Немає заявки з таким номером, або телефон інший: 404 з однаковим повідомленням «Заявку не знайдено». Так за відповіддю не вгадати, чи існує заявка з цим номером (AC-2.2, AC-2.3).

Відповідь 200:

```json
{ "data": {
  "number": 17,
  "status": "assigned",
  "statusText": "Призначено огляд на 05.12.2026",
  "createdAt": "2026-12-01T08:00:00.000Z",
  "address": "Київ, вул. Садова, 1",
  "roofType": "slate",
  "roofTypeOther": null,
  "desiredDate": "2026-12-03",
  "inspectionDate": "2026-12-05",
  "result": null,
  "cancelReason": null,
  "canCancel": true
} }
```

- `statusText` будується на сервері за таблицею «Що бачить клієнт», щоб текст був один і той самий скрізь.
- `result` є лише в `inspected`: `{ "needsRepair": true, "comment": "..." }`, без фото інспектора (AC-2.4) і без позначки про виправлення (Р-7).
- `cancelReason` є лише тоді, коли скасував диспетчер (AC-2.5).
- `canCancel` дорівнює true у `new` і `assigned`; ним користується кнопка скасування з T-06.
- Імені інспектора, коментаря «огляд не відбувся» і внутрішніх полів клієнт не отримує.

#### Збереження фото

Спільне для заявки (T-03) і результату огляду (T-12): `src/services/photoStorage.ts`.

1. Файли записуються в `data/uploads/<id>` до запису в базу.
2. Заявка (чи результат) і записи про фото зберігаються в базі однією транзакцією.
3. Якщо транзакція не вдалася, записані файли видаляються. Тому не буває ні заявки з фото, яких немає на диску, ні файлів без заявки.

Тести запускаються з `DATA_DIR` у тимчасовій папці (vitest.config.ts), тож не чіпають справжню `data/`.

### Вхід

| Метод і шлях | Що робить | AC |
|---|---|---|
| POST /api/auth/login | `{ login, password }` → cookie сесії, роль і адреса своєї сторінки | AC-12.1, AC-12.2 |
| POST /api/auth/logout | завершити сесію | AC-12.6 |
| GET /api/auth/me | хто увійшов | AC-12.3 |

### Диспетчер (роль `dispatcher`)

| Метод і шлях | Що робить | AC |
|---|---|---|
| GET /api/dispatcher/requests?status=&inspectorId= | список, термінові першими, далі від найстаріших | AC-5.1 – AC-5.3, AC-5.5, AC-5.6, AC-3.3 |
| GET /api/dispatcher/requests/:id | заявка з усіма полями і фото | AC-5.4 |
| POST /api/dispatcher/requests | заявка за дзвінком, ті самі поля + згода | AC-4.1 – AC-4.4 |
| GET /api/dispatcher/inspectors | список інспекторів для призначення | AC-6.1 |
| PUT /api/dispatcher/requests/:id/assignment | `{ inspectorId, date }` | AC-6.1 – AC-6.7, AC-10.3 |
| POST /api/dispatcher/requests/:id/cancel | `{ reason }` | AC-7.1 – AC-7.3 |
| PUT /api/dispatcher/requests/:id/urgent | `{ urgent }` | AC-7.4, AC-7.5 |
| PUT /api/dispatcher/requests/:id/result | `{ needsRepair, comment }` | AC-11.2, AC-11.3 |

### Інспектор (роль `inspector`)

| Метод і шлях | Що робить | AC |
|---|---|---|
| GET /api/inspector/inspections?date= | свої огляди на дату (за замовчуванням сьогодні), термінові першими | AC-8.1 – AC-8.4 |
| GET /api/inspector/inspections/:id | один свій огляд, чужий → 404 | AC-8.3, AC-11.1 |
| POST /api/inspector/inspections/:id/result | multipart: `needsRepair`, `comment`, `photos` (до 10) | AC-9.1 – AC-9.5, AC-11.1 |
| POST /api/inspector/inspections/:id/missed | `{ comment }` | AC-10.1, AC-10.2 |

### Фото

| Метод і шлях | Хто | AC |
|---|---|---|
| GET /api/photos/:id | диспетчер - будь-яке фото; інспектор - фото своїх оглядів; клієнт - жодного | AC-2.4, AC-5.4, AC-8.1 |

### Сторінки

| Сторінка | Хто | Захист |
|---|---|---|
| / (index.html) | клієнт: форма заявки | відкрита |
| /status.html | клієнт: статус і скасування | відкрита |
| /login.html | працівники | відкрита |
| /staff/dispatcher.html | диспетчер | сервер перевіряє сесію і роль: без входу переадресація на /login.html, інша роль → 403 (AC-12.3, AC-12.4) |
| /staff/inspector.html | інспектор | так само |

Сторінки працівників лежать в окремій папці `public/staff/`, і сервер перевіряє доступ до всієї папки. Якби вони лежали поруч з відкритими, на Windows запит `/DISPATCHER.HTML` (інший регістр) міг би віддати файл в обхід перевірки.

Права в API перевіряються на рівні групи маршрутів: усе під `/api/dispatcher/*` проходить `authenticate → requireRole('dispatcher')`, усе під `/api/inspector/*` - `authenticate → requireRole('inspector')`. Тому новий маршрут у групі не може випадково лишитися без перевірки.

## Покриття AC тестами

| AC | Тест |
|---|---|
| AC-1.1 – AC-1.12 | tests/client-request.test.ts, tests/dates.test.ts, tests/phone.test.ts |
| AC-2.1 – AC-2.6 | tests/client-status.test.ts |
| AC-3.1 – AC-3.3 | tests/client-cancel.test.ts |
| AC-4.1 – AC-4.4 | tests/dispatcher-request.test.ts |
| AC-5.1 – AC-5.6 | tests/dispatcher-list.test.ts |
| AC-6.1 – AC-6.7 | tests/assignment.test.ts |
| AC-7.1 – AC-7.5 | tests/dispatcher-cancel-urgent.test.ts |
| AC-8.1 – AC-8.4 | tests/inspector-list.test.ts |
| AC-9.1 – AC-9.5 | tests/inspection-result.test.ts |
| AC-10.1 – AC-10.4 | tests/inspection-missed.test.ts |
| AC-11.1 – AC-11.3 | tests/result-correction.test.ts |
| AC-12.1 – AC-12.6 | tests/auth.test.ts |

Тести перевіряють поведінку через API. Те, що лише в інтерфейсі (повідомлення біля поля, зручність на смартфоні), перевіряємо вручну за чек-листом у T-17.
