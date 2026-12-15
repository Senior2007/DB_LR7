\set ON_ERROR_STOP on
BEGIN;

-- Например, запись об изменении карточки в той же транзакции.
WITH edited AS (
    UPDATE equipment_items
    SET description = description || ' Проверка комплекта.'
    WHERE inventory_code = 'CAM-01'
    RETURNING id, inventory_code
)
INSERT INTO audit_events (actor_id, actor_name, action, entity_type, entity_id, details)
SELECT u.id, u.display_name, 'equipment.update', 'equipment', e.id,
       jsonb_build_object('inventoryCode', e.inventory_code)
FROM edited e CROSS JOIN app_users u
WHERE u.username = 'admin'
RETURNING id, occurred_at, tableoid::regclass AS partition;

-- Откуда PostgreSQL читает строки текущего месяца.
SELECT date_trunc('month', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS month_start,
       (date_trunc('month', now() AT TIME ZONE 'UTC') + interval '1 month') AT TIME ZONE 'UTC' AS month_end
\gset

SELECT tableoid::regclass AS partition, count(*) AS events
FROM audit_events
WHERE occurred_at >= :'month_start'::timestamptz AND occurred_at < :'month_end'::timestamptz
GROUP BY tableoid;

EXPLAIN (COSTS OFF)
SELECT id, occurred_at, actor_name, action
FROM audit_events
WHERE occurred_at >= :'month_start'::timestamptz AND occurred_at < :'month_end'::timestamptz
ORDER BY occurred_at DESC, id DESC
LIMIT 30;

-- Курсор для страницы после первых пяти событий. Пара задаёт точную позицию при равном времени.
WITH cursor_row AS (
    SELECT occurred_at, id
    FROM audit_events
    WHERE occurred_at >= :'month_start'::timestamptz AND occurred_at < :'month_end'::timestamptz
    ORDER BY occurred_at DESC, id DESC
    LIMIT 1 OFFSET 4
)
SELECT e.id, e.occurred_at, e.actor_name, e.action
FROM audit_events e
WHERE e.occurred_at >= :'month_start'::timestamptz AND e.occurred_at < :'month_end'::timestamptz
  AND (e.occurred_at, e.id) < (SELECT occurred_at, id FROM cursor_row)
ORDER BY e.occurred_at DESC, e.id DESC
LIMIT 5;

ROLLBACK;
