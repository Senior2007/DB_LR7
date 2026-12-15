\set ON_ERROR_STOP on
BEGIN;

CREATE TEMP TABLE benchmark_loans (
    id integer PRIMARY KEY,
    equipment_id integer NOT NULL,
    borrower_id integer NOT NULL,
    issued_at timestamptz NOT NULL,
    due_at timestamptz NOT NULL,
    returned_at timestamptz
) ON COMMIT DROP;

INSERT INTO benchmark_loans (id, equipment_id, borrower_id, issued_at, due_at, returned_at)
SELECT n, n % 500 + 1, n % 400 + 1, issued_at,
       issued_at + interval '7 days', issued_at + interval '3 days'
FROM generate_series(1, 120000) AS rows(n)
CROSS JOIN LATERAL (VALUES (timestamptz '2025-01-01 00:00:00+00' + n * interval '1 minute')) AS times(issued_at);

ANALYZE benchmark_loans;

\echo Без индекса по получателю
EXPLAIN (ANALYZE, BUFFERS)
SELECT id, equipment_id, issued_at, due_at, returned_at
FROM benchmark_loans
WHERE borrower_id = 42
ORDER BY issued_at DESC, id DESC
LIMIT 50;

CREATE INDEX benchmark_loans_borrower_idx
    ON benchmark_loans (borrower_id, issued_at DESC, id DESC);

ANALYZE benchmark_loans;

\echo С индексом по получателю и времени выдачи
EXPLAIN (ANALYZE, BUFFERS)
SELECT id, equipment_id, issued_at, due_at, returned_at
FROM benchmark_loans
WHERE borrower_id = 42
ORDER BY issued_at DESC, id DESC
LIMIT 50;

SELECT pg_size_pretty(pg_relation_size('benchmark_loans_borrower_idx')) AS index_size;

ROLLBACK;
