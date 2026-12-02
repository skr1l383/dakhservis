# Як виконати задачу крок за кроком

Рецепт для будь-якої задачі з [tasks.md](specs/001-inspection-requests/tasks.md). Правила проєкту в [AGENTS.md](AGENTS.md), маршрути і таблиці бази в [plan.md](specs/001-inspection-requests/plan.md), навіщо така структура в [ADR-001](specs/001-inspection-requests/adr/001-code-structure.md). Живий приклад - задача T-02 (вхід працівників): відкривай її файли поруч, коли щось незрозуміло.

## 0. Перший запуск (один раз)

Потрібен Node.js 22.18 або новіший (`node -v`).

```powershell
git clone https://github.com/skr1l383/dakhservis.git
cd dakhservis
npm install
npm run seed      # акаунти: dispatcher, inspector1, inspector2, inspector3, пароль dakh2026
npm run dev       # http://localhost:3000/login.html, сервер сам перезапускається після змін
```

**Тести запускай з PowerShell або з терміналу VS Code, не з Git Bash.** Git Bash передає шлях з маленькою `c:`, і vitest через це вантажиться двічі та падає з `Cannot read properties of undefined (reading 'config')` ще до тестів.

```powershell
npm test            # усі тести
npx vitest run tests/auth.test.ts   # один файл
npm run typecheck   # перевірка типів TypeScript
```

## 1. Гілка

```powershell
git switch main
git pull origin main
git switch -c T-08-dispatcher-list   # номер і коротка назва задачі
```

Позначити задачу в tasks.md як `[~]` можна окремим комітом наприкінці разом з `[x]`.

## 2. Тест спершу

1. Відкрий у spec.md критерії, які закриває задача (рядок «Закриває» в tasks.md).
2. Створи файл тесту з tasks.md, наприклад `tests/dispatcher-list.test.ts`.
3. На кожен AC щонайменше один `it`, назва починається з номера AC:
   `it('AC-5.2: термінові першими, всередині групи від найстаріших', ...)`.
4. Запусти тест і переконайся, що він **падає**. Тест, що проходить до коду, нічого не перевіряє.

Що є в `tests/helpers.ts`:

| Функція | Що робить |
|---|---|
| `createTestApp()` | застосунок з чистою базою в пам'яті і чотирма акаунтами; викликай у `beforeEach` |
| `loginAs(app, 'dispatcher')` | агент supertest, що вже увійшов; далі `agent.get(...)`, `agent.post(...)` |
| `setNow('2026-12-01T10:00:00+02:00')` | фіксує «зараз» для сервера; після кожного тесту скидається сама |

Заявки для тестів, поки T-03 не злита, створюй прямо в базі через `tests/fixtures.ts`. Її робить Денис у T-08, приблизно так:

```ts
import { getDb } from '../src/db/connect.ts'

export function insertRequest(overrides: Record<string, unknown> = {}): number {
  const row = {
    client_name: 'Іван Петренко', phone: '+380671234567', address: 'Київ, вул. Садова, 1',
    roof_type: 'slate', description: 'Протікає над кухнею', desired_date: '2026-12-03',
    is_urgent: 0, consent: 1, created_at: '2026-12-01T09:00:00.000Z', status: 'new',
    ...overrides,
  }
  const cols = Object.keys(row)
  const result = getDb()
    .prepare(`INSERT INTO requests (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`)
    .run(...(Object.values(row) as (string | number | null)[]))
  return Number(result.lastInsertRowid)
}
```

Кожен маршрут працівника перевіряй і на чужу роль. Загальні 401 і 403 вже є в `tests/auth.test.ts`, але якщо у твоєму маршруті є своє правило (наприклад, інспектор бачить лише свої огляди → 404 на чужий), на нього потрібен окремий тест.

## 3. Код: від бази до маршруту

Порядок шарів завжди однаковий. Приклад нижче - маленький маршрут зі списком інспекторів для призначення (GET /api/dispatcher/inspectors, частина T-09).

### 3.1 Модель: увесь SQL - `src/models/`

SQL пишеться **лише** тут. Додай функцію в модель потрібної таблиці (`userModel.ts`, `requestModel.ts`, `photoModel.ts`).

```ts
// src/models/userModel.ts
export function listInspectors(): { id: number; name: string }[] {
  return getDb().prepare("SELECT id, name FROM users WHERE role = 'inspector' ORDER BY name").all() as { id: number; name: string }[]
}
```

Значення лише через `?`, ніколи не вклеюй дані користувача в рядок SQL.

### 3.2 Валідатор - `src/validators/`

Перевіряє поля, що прийшли від браузера, і збирає **всі** помилки разом, а не першу. Повертає чисті дані або кидає `AppError.validation([{ field, message }])`. Приклад: `src/validators/authValidators.ts`, спільні перевірки в `common.ts`.

Назва поля в помилці (`field`) має збігатися з `name` поля у формі: так `showFieldErrors` у `public/js/api.js` покаже помилку біля потрібного поля.

### 3.3 Сервіс: уся логіка - `src/services/`

Правила спеки живуть тут: хто з якого статусу що може, ліміт 4 огляди, «від завтра», «пн–пт». Сервіс викликає моделі і кидає `AppError`:

| Ситуація | Що кидати |
|---|---|
| поле неправильне | `AppError.validation([...])` → 400 |
| заявки немає або вона чужа | `AppError.notFound()` → 404 (не 403: не підказуємо, що номер існує) |
| дія не в тому статусі | `AppError.conflict('WRONG_STATUS', 'Заявку вже скасовано')` → 409 |
| у інспектора вже 4 огляди | `AppError.conflict('INSPECTOR_DAY_FULL', '...')` → 409 |

Статуси і ролі бери з `src/constants.ts` (`STATUS.NEW`, `ROLE.INSPECTOR`), а не пиши рядком. «Зараз» бери з `now()` у `src/utils/clock.ts`, а не через `new Date()`, інакше тести з `setNow` не працюватимуть.

```ts
// src/services/inspectorService.ts
import { listInspectors } from '../models/userModel.ts'
export const getInspectors = () => listInspectors()
```

### 3.4 Контролер - `src/controllers/`

Тонкий: дістав дані із запиту, викликав **одну** функцію сервісу, відповів через `ok`, `created` або `noContent` з `respond.ts`. Жодних `if` про статуси і жодного SQL. `try/catch` не потрібен: Express 5 сам передає помилку з async-функції в `errorHandler`.

```ts
// src/controllers/inspectorController.ts
import type { Request, Response } from 'express'
import * as inspectorService from '../services/inspectorService.ts'
import { ok } from './respond.ts'

export function list(_req: Request, res: Response) {
  ok(res, inspectorService.getInspectors())
}
```

### 3.5 Маршрут - `src/routes/`

| Хто | Файл | Перевірка входу і ролі |
|---|---|---|
| клієнт (без входу) | новий `src/routes/requestRoutes.ts`, підключити в `index.ts` як `/requests` | не потрібна |
| диспетчер | `src/routes/dispatcherRoutes.ts` | уже стоїть на всій групі |
| інспектор | `src/routes/inspectorRoutes.ts` | уже стоїть на всій групі |

```ts
// src/routes/dispatcherRoutes.ts
dispatcherRoutes.get('/inspectors', inspectorController.list)
```

Шлях пишеться без префікса групи: `'/inspectors'` стане `/api/dispatcher/inspectors`. Порядок у ланцюжку: `upload` (якщо є фото) → контролер.

### 3.6 Фото

Завантаження фото (multer) робить T-03 у `src/middleware/upload.ts`: ліміти 10 МБ, JPEG або PNG за першими байтами файлу, кількість. Результат огляду в T-12 використовує той самий middleware з лімітом 10 фото, нового не пишемо.

### 3.7 Сторінка - `public/`

- Відкриті сторінки клієнта лежать у `public/`, сторінки працівників у `public/staff/` (сервер віддає їх лише після перевірки ролі).
- Скрипт сторінки кладеться в `public/js/pages/<назва>.js` і підключається як `<script type="module">`.
- Запити до сервера роби через `api()` і `apiForm()` з `public/js/api.js`, помилки біля полів показує `showFieldErrors(form, error)`.
- На сторінках працівників першим викликай `initStaffPage()` з `public/js/staff.js`: він покаже ім'я і підключить «Вийти».
- Класи стилів (`.card`, `.field-error`, `.urgent`, `button.secondary`) уже є в `public/css/style.css`. Перевір сторінку на вузькому екрані: F12 → значок телефона.

### Нагадування про TypeScript

- Імпорт пиши з розширенням: `from '../models/userModel.ts'`.
- `enum` і `namespace` не можна: Node запускає TS без збирання і вміє лише стирати типи. Замість `enum` використовуй об'єкт `as const`, як у `constants.ts`.

## 4. Перевірка

```powershell
npm test
npm run typecheck
```

Мають пройти **всі** тести, не лише твої. Падає старий тест - значить, ти щось зламав. Тест не можна видаляти, ставити `skip` чи послаблювати; якщо він здається неправильним, напиши в чат команди.

Потім відкрий сторінку в браузері (`npm run dev`) і пройди задачу руками так, як це робитиме диспетчер чи інспектор.

## 5. Коміт

Один коміт на задачу, номер на початку, у дужках AC:

```powershell
git add src tests public
git commit -m "T-08: список заявок диспетчера (AC-5.1 – AC-5.4)"
```

Якщо по ходу треба змінити spec.md, plan.md чи tasks.md, це **окремий коміт перед** кодом, а зміна spec.md - ще й із записом у «Журнал змін».

## 6. PR і ревʼю

```powershell
git pull origin main         # підтягнути те, що злив напарник
npm test                     # ще раз після злиття
git push -u origin T-08-dispatcher-list
```

На GitHub відкрий PR у `main`. Опис підставиться сам із шаблону `.github/pull_request_template.md`: заповни задачу, AC, тести і як перевірити руками. Ревʼюїть інший учасник, ставлячи галочки в чек-листі шаблону:

- [ ] кожен AC задачі має тест, назва тесту починається з номера AC;
- [ ] `npm test` і `npm run typecheck` проходять;
- [ ] маршрут працівника лежить у своїй групі (`dispatcherRoutes`, `inspectorRoutes`);
- [ ] чужа заявка чи чужий огляд дає 404;
- [ ] SQL лише в `models/`, логіка лише в `services/`, контролер тонкий;
- [ ] у коміті лише файли цієї задачі;
- [ ] сторінка нормально виглядає на вузькому екрані.

Після «Approve» ревʼюер зливає PR, автор позначає задачу `[x]` у tasks.md.
