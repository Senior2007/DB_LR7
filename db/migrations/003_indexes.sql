CREATE UNIQUE INDEX loans_one_open_per_item_idx
    ON loans (equipment_id) WHERE returned_at IS NULL;

CREATE INDEX loans_borrower_history_idx
    ON loans (borrower_id, issued_at DESC, id DESC);

CREATE INDEX loans_equipment_idx ON loans (equipment_id);
CREATE INDEX equipment_items_category_idx ON equipment_items (category_id);
CREATE INDEX sessions_user_idx ON sessions (user_id);
CREATE INDEX audit_events_actor_idx ON audit_events (actor_id, occurred_at DESC, id DESC);
