# Задачі

Кожна задача робиться в окремій гілці `T-xx-коротка-назва`, через PR, другий учасник ревʼюїть. Спершу тест з AC, потім код. Задача готова, коли проходять її тести і всі попередні.

Позначки: [ ] не почато, [~] в роботі, [x] готово.

## Спільно

### [x] T-01. Каркас і база
- Закриває: основа для всіх AC. Тест на AC-12.1 перевіряє, що після seed є 1 диспетчер і 3 інспектори.
- Залежить від: -
- Що зробити: package.json, tsconfig (strict), Vitest; `createApp`, `errorHandler`, `AppError`; схема бази з plan.md; `npm run seed`; роздача сторінок з `public/`.
- Тест: tests/setup.test.ts
- Виконує: Олександр і Денис

### [x] T-02. Вхід працівників і доступ ролей
- Закриває: AC-12.1 – AC-12.6
- Залежить від: T-01
- Що зробити: login, logout, me; `authenticate`, `requireRole`; захист папки /staff/ і груп /api/dispatcher, /api/inspector; сторінка login.html, кнопка «Вийти».
- Тест: tests/auth.test.ts
- Виконує: Олександр і Денис

## Олександр

### [ ] T-03. Створення заявки клієнтом (API)
- Закриває: AC-1.1 – AC-1.12
- Залежить від: T-01
- Що зробити: POST /api/requests, перевірка полів, дат, телефону, фото (multer).
- Тест: tests/client-request.test.ts, tests/dates.test.ts, tests/phone.test.ts
- Виконує: Олександр

### [ ] T-04. Форма заявки клієнта (сторінка)
- Закриває: AC-1.1 – AC-1.12 в інтерфейсі, вимога про смартфон
- Залежить від: T-03
- Що зробити: public/index.html, js/api.js, js/pages/client-form.js; помилки біля полів; після успіху показати номер.
- Тест: API покрито в T-03, сторінка перевіряється вручну за чек-листом T-17
- Виконує: Олександр

### [ ] T-05. Статус заявки за номером і телефоном
- Закриває: AC-2.1 – AC-2.6
- Залежить від: T-03
- Що зробити: POST /api/requests/status, public/status.html.
- Тест: tests/client-status.test.ts
- Виконує: Олександр

### [ ] T-06. Скасування заявки клієнтом
- Закриває: AC-3.1 – AC-3.3
- Залежить від: T-05
- Що зробити: POST /api/requests/cancel, кнопка на status.html.
- Тест: tests/client-cancel.test.ts
- Виконує: Олександр

### [ ] T-07. Заявка від диспетчера за дзвінком
- Закриває: AC-4.1 – AC-4.4
- Залежить від: T-02, T-03
- Що зробити: POST /api/dispatcher/requests (ті самі перевірки, що в T-03), форма на staff/dispatcher.html.
- Тест: tests/dispatcher-request.test.ts
- Виконує: Олександр

### [ ] T-10. Скасування диспетчером і терміновість
- Закриває: AC-7.1 – AC-7.5
- Залежить від: T-08
- Що зробити: POST /api/dispatcher/requests/:id/cancel, PUT /api/dispatcher/requests/:id/urgent, кнопки в картці заявки.
- Тест: tests/dispatcher-cancel-urgent.test.ts
- Виконує: Олександр

## Денис

### [ ] T-08. Список заявок диспетчера
- Закриває: AC-5.1 – AC-5.4
- Залежить від: T-02, T-03
- Що зробити: GET /api/dispatcher/requests, GET /api/dispatcher/requests/:id, GET /api/photos/:id, сторінка staff/dispatcher.html.
- Тест: tests/dispatcher-list.test.ts
- Виконує: Денис

### [ ] T-09. Призначення і перепризначення, ліміт 4 на день
- Закриває: AC-6.1 – AC-6.7
- Залежить від: T-08
- Що зробити: GET /api/dispatcher/inspectors, PUT /api/dispatcher/requests/:id/assignment, вибір інспектора і дати в картці.
- Тест: tests/assignment.test.ts
- Виконує: Денис

### [ ] T-11. Сторінка інспектора
- Закриває: AC-8.1 – AC-8.3
- Залежить від: T-09
- Що зробити: GET /api/inspector/inspections, GET /api/inspector/inspections/:id, staff/inspector.html під телефон.
- Тест: tests/inspector-list.test.ts
- Виконує: Денис

### [ ] T-12. Результат огляду
- Закриває: AC-9.1 – AC-9.5, AC-11.1
- Залежить від: T-11
- Що зробити: POST /api/inspector/inspections/:id/result, форма результату з фото.
- Тест: tests/inspection-result.test.ts, tests/result-correction.test.ts (AC-11.1)
- Виконує: Денис

### [ ] T-13. Огляд не відбувся
- Закриває: AC-10.1 – AC-10.4
- Залежить від: T-11, T-05
- Що зробити: POST /api/inspector/inspections/:id/missed, позначка в списку диспетчера.
- Тест: tests/inspection-missed.test.ts
- Виконує: Денис

### [ ] T-14. Виправлення результату диспетчером
- Закриває: AC-11.2, AC-11.3
- Залежить від: T-12
- Що зробити: PUT /api/dispatcher/requests/:id/result, форма в картці заявки.
- Тест: tests/result-correction.test.ts
- Виконує: Денис

## Можна відкласти (після обов'язкового)

### [ ] T-15. Фільтри диспетчера
- Закриває: AC-5.5, AC-5.6
- Залежить від: T-08
- Тест: tests/dispatcher-list.test.ts
- Виконує: Денис

### [ ] T-16. Інша дата в інспектора
- Закриває: AC-8.4
- Залежить від: T-11
- Тест: tests/inspector-list.test.ts
- Виконує: Денис

## Перед демо

### [ ] T-17. Перевірка на телефоні і повне покриття AC
- Закриває: «Інші вимоги» спеки; перевірка, що кожен AC має тест
- Залежить від: усі вище
- Що зробити: пройти чек-лист на смартфоні (форма, статус, сторінка інспектора), звірити таблицю покриття в plan.md з тестами, репетиція демо.
- Виконує: Олександр і Денис
