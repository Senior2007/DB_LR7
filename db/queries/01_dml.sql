\set ON_ERROR_STOP on
BEGIN;

-- Создание пользователя. В приложении сюда поступает хэш, вычисленный сервером.
INSERT INTO app_users (username, display_name, password_hash, role)
VALUES ('sql.example.' || txid_current(), 'Тестовый пользователь', 'example-disabled', 'member')
RETURNING id AS user_id \gset

-- Создание сессии. Сервер хранит хэш токена, который он выдал браузеру.
INSERT INTO sessions (token_hash, user_id, expires_at)
VALUES ('example-disabled-' || txid_current(), :user_id, now() + interval '12 hours');

-- Добавление категории и единицы инвентаря.
INSERT INTO categories (name)
VALUES ('Учебный пример ' || txid_current())
RETURNING id AS category_id \gset

INSERT INTO equipment_items (category_id, name, inventory_code, description)
VALUES (:category_id, 'Тестовый объектив', 'SQL-' || txid_current(), '35 мм')
RETURNING id AS item_id \gset

UPDATE equipment_items
SET description = '35 мм, крышка и бленда в комплекте'
WHERE id = :item_id
RETURNING id, description;

-- Выдача с сохранением имени получателя для истории.
INSERT INTO loans (equipment_id, borrower_id, borrower_name, due_at)
SELECT e.id, u.id, u.display_name, now() + interval '2 days'
FROM equipment_items e CROSS JOIN app_users u
WHERE e.id = :item_id AND e.active AND u.id = :user_id
RETURNING id AS loan_id \gset

UPDATE loans
SET returned_at = now()
WHERE id = :loan_id AND returned_at IS NULL
RETURNING id, returned_at;

-- При удалении пользователя сессия удаляется, запись о выдаче остаётся.
DELETE FROM app_users WHERE id = :user_id;

SELECT id, borrower_id, borrower_name, returned_at FROM loans WHERE id = :loan_id;
SELECT count(*) AS sessions_left FROM sessions WHERE user_id = :user_id;

-- Карточку с историей можно снять с выдачи, карточку без истории можно удалить.
UPDATE equipment_items SET active = false WHERE id = :item_id;

INSERT INTO equipment_items (category_id, name, inventory_code)
VALUES (:category_id, 'Тестовый фильтр', 'SQL-F-' || txid_current())
RETURNING id AS removable_item_id \gset

DELETE FROM equipment_items e
WHERE e.id = :removable_item_id AND NOT EXISTS (SELECT 1 FROM loans l WHERE l.equipment_id = e.id)
RETURNING e.id;

ROLLBACK;
