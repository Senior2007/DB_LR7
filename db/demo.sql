INSERT INTO categories (name)
VALUES ('Фото и видео'), ('Звук'), ('Свет'), ('Презентации'), ('Электроника')
ON CONFLICT (name) DO NOTHING;

WITH fixtures (inventory_code, category, name, description, active) AS (
    VALUES
        ('CAM-01', 'Фото и видео', 'Камера Fujifilm X-T30 II', 'Объектив 18–55 мм, карта памяти и запасной аккумулятор.', true),
        ('TRI-01', 'Фото и видео', 'Штатив Manfrotto Compact', 'До 155 см. В комплекте чехол и быстросъёмная площадка.', true),
        ('MIC-01', 'Звук', 'Радиосистема RØDE Wireless GO II', 'Два передатчика, приёмник и кабель USB-C.', true),
        ('MIC-02', 'Звук', 'Микрофон Shure SM58', 'Динамический микрофон для записи голоса. Кабель XLR.', true),
        ('REC-01', 'Звук', 'Рекордер Zoom H1n', 'Портативная стереозапись на карту microSD.', true),
        ('LGT-01', 'Свет', 'Свет Godox SL60W', 'Постоянный свет 60 Вт, стойка и софтбокс.', true),
        ('PRJ-01', 'Презентации', 'Проектор Epson EB-FH06', 'Full HD. Кабель HDMI и пульт в сумке.', true),
        ('ELC-01', 'Электроника', 'Arduino Starter Kit', 'Arduino Uno, макетная плата, датчики и проводники.', true),
        ('ELC-02', 'Электроника', 'Мультиметр UNI-T UT61E+', 'Измерение напряжения, сопротивления и тока.', true),
        ('ELC-03', 'Электроника', 'Паяльная станция Quick 857DW+', 'Термофен. Комплект насадок на проверке.', false)
), added_items AS (
    INSERT INTO equipment_items (category_id, name, inventory_code, description, active)
    SELECT c.id, f.name, f.inventory_code, f.description, f.active
    FROM fixtures f JOIN categories c ON c.name = f.category
    ON CONFLICT (inventory_code) DO NOTHING
    RETURNING id, inventory_code, name
), demo_dates AS (
    SELECT now() AS anchor_time,
           (date_trunc('month', now() AT TIME ZONE 'UTC') - interval '1 month' + interval '6 hours') AT TIME ZONE 'UTC' AS last_month
), loan_fixtures (inventory_code, issued_at, due_at, returned_at) AS (
    SELECT 'MIC-01', anchor_time - interval '1 day', anchor_time + interval '4 days', NULL::timestamptz FROM demo_dates
    UNION ALL
    SELECT 'PRJ-01', anchor_time - interval '8 days', anchor_time - interval '2 days', NULL::timestamptz FROM demo_dates
    UNION ALL
    SELECT 'TRI-01', last_month, last_month + interval '7 days', last_month + interval '3 days' FROM demo_dates
), added_loans AS (
    INSERT INTO loans (equipment_id, borrower_id, borrower_name, issued_at, due_at, returned_at)
    SELECT e.id, u.id, u.display_name, f.issued_at, f.due_at, f.returned_at
    FROM loan_fixtures f
    JOIN added_items e ON e.inventory_code = f.inventory_code
    JOIN app_users u ON u.username = 'member'
    RETURNING id, equipment_id, issued_at, due_at, returned_at
), events (occurred_at, action, entity_type, entity_id, details) AS (
    SELECT now(), 'equipment.create', 'equipment', id, jsonb_build_object('name', name, 'inventoryCode', inventory_code)
    FROM added_items
    UNION ALL
    SELECT issued_at, 'loan.issue', 'loan', id, jsonb_build_object('equipmentId', equipment_id, 'dueAt', due_at)
    FROM added_loans
    UNION ALL
    SELECT returned_at, 'loan.return', 'loan', id, jsonb_build_object('equipmentId', equipment_id)
    FROM added_loans WHERE returned_at IS NOT NULL
)
INSERT INTO audit_events (occurred_at, actor_id, actor_name, action, entity_type, entity_id, details)
SELECT e.occurred_at, u.id, u.display_name, e.action, e.entity_type, e.entity_id, e.details
FROM events e JOIN app_users u ON u.username = 'admin';
