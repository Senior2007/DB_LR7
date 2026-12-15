\set ON_ERROR_STOP on
\set username member

-- Проверка роли для входа. Приложение дополнительно проверяет хэш пароля.
SELECT id, username, display_name, role
FROM app_users
WHERE username = lower(:'username');

-- Активные сессии с учётной записью, хэши в выводе отсутствуют.
SELECT u.username, s.expires_at
FROM sessions s JOIN app_users u ON u.id = s.user_id
WHERE s.expires_at > now()
ORDER BY s.expires_at;

-- Каталог с состоянием на момент запроса.
SELECT e.inventory_code, e.name, c.name AS category,
       CASE
           WHEN NOT e.active THEN 'Снято с выдачи'
           WHEN l.due_at < now() THEN 'Просрочено'
           WHEN l.id IS NOT NULL THEN 'Выдано'
           ELSE 'Доступно'
       END AS status
FROM equipment_items e
JOIN categories c ON c.id = e.category_id
LEFT JOIN loans l ON l.equipment_id = e.id AND l.returned_at IS NULL
ORDER BY c.name, e.name;

-- Последние выдачи выбранного пользователя.
SELECT l.id, e.inventory_code, e.name, l.issued_at, l.due_at, l.returned_at
FROM loans l JOIN equipment_items e ON e.id = l.equipment_id
WHERE l.borrower_id = (SELECT id FROM app_users WHERE username = lower(:'username'))
ORDER BY l.issued_at DESC, l.id DESC
LIMIT 50;

-- Сводка выдач для администратора.
SELECT count(*) FILTER (WHERE returned_at IS NULL) AS open_count,
       count(*) FILTER (WHERE returned_at IS NULL AND due_at < now()) AS overdue_count,
       count(*) FILTER (WHERE returned_at IS NOT NULL) AS returned_count
FROM loans;
