import express from 'express';
import { administrator } from './auth.ts';
import { audit, auditActions } from './audit.ts';
import { pool, transaction } from './db.ts';
import { body, calendarDate, HttpError, id, password, text, username } from './http.ts';
import { hashPassword } from './passwords.ts';

export const adminRoutes = express.Router();
adminRoutes.use(['/users', '/audit'], (_req, res, next) => {
  administrator(res);
  next();
});

adminRoutes.get('/users', async (_req, res) => {
  const result = await pool.query(`
    SELECT id, username, display_name AS "displayName", role, created_at AS "createdAt"
    FROM app_users ORDER BY display_name, id`);
  res.json({ users: result.rows });
});

adminRoutes.post('/users', async (req, res) => {
  const actor = administrator(res);
  const input = body(req);
  const login = username(input.username);
  const displayName = text(input.displayName, 'Имя', 80);
  const role = input.role;
  if (role !== 'admin' && role !== 'member') throw new HttpError(400, 'Выберите группу пользователя.');
  const hash = await hashPassword(password(input.password, 8));

  const userId = await transaction(async (client) => {
    const result = await client.query<{ id: number }>(`
      INSERT INTO app_users (username, display_name, password_hash, role)
      VALUES ($1, $2, $3, $4) RETURNING id`, [login, displayName, hash, role]);
    const userId = result.rows[0].id;
    await audit(client, actor, 'user.create', { type: 'user', id: userId }, { username: login, displayName, role });
    return userId;
  });
  res.status(201).json({ id: userId });
});

adminRoutes.delete('/users/:id', async (req, res) => {
  const actor = administrator(res);
  const userId = id(req.params.id);
  if (userId === actor.id) throw new HttpError(409, 'Свою учётную запись удалить нельзя.');
  await transaction(async (client) => {
    await client.query('SELECT pg_advisory_xact_lock(7100702)');
    const ownAccount = await client.query(`SELECT 1 FROM app_users WHERE id = $1 AND role = 'admin'`, [actor.id]);
    if (!ownAccount.rowCount) throw new HttpError(401, 'Войдите в систему.');
    const result = await client.query<{ username: string; displayName: string; role: string }>(`
      SELECT username, display_name AS "displayName", role FROM app_users WHERE id = $1 FOR UPDATE`, [userId]);
    const target = result.rows[0];
    if (!target) throw new HttpError(404, 'Пользователь не найден.');
    const open = await client.query(`SELECT 1 FROM loans WHERE borrower_id = $1 AND returned_at IS NULL LIMIT 1`, [userId]);
    if (open.rowCount) throw new HttpError(409, 'У пользователя есть открытые выдачи.');
    await client.query('DELETE FROM app_users WHERE id = $1', [userId]);
    await audit(client, actor, 'user.delete', { type: 'user', id: userId }, target);
  });
  res.sendStatus(204);
});

function readCursor(value: unknown): readonly [string | null, string | null] {
  if (value === undefined) return [null, null];
  if (typeof value !== 'string' || value.length > 80 || !/^[\w-]+$/.test(value)) {
    throw new HttpError(400, 'Некорректная позиция в журнале.');
  }
  const [stamp, eventId, extra] = Buffer.from(value, 'base64url').toString('utf8').split('|');
  if (!/^[1-9]\d{3}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/.test(stamp) ||
      !Number.isFinite(Date.parse(stamp)) || !eventId || !/^[1-9]\d{0,18}$/.test(eventId) ||
      BigInt(eventId) > 9_223_372_036_854_775_807n || extra !== undefined) {
    throw new HttpError(400, 'Некорректная позиция в журнале.');
  }
  return [stamp, eventId];
}

adminRoutes.get('/audit', async (req, res) => {
  const from = req.query.from === undefined ? null : calendarDate(req.query.from);
  const to = req.query.to === undefined ? null : calendarDate(req.query.to);
  if (from && to && from > to) throw new HttpError(400, 'Начальная дата позже конечной.');
  const action = req.query.action ?? null;
  if (action !== null && !auditActions.some((known) => known === action)) {
    throw new HttpError(400, 'Неизвестный тип события.');
  }
  const limit = req.query.limit === undefined ? 50 : id(req.query.limit);
  if (limit > 100) throw new HttpError(400, 'За один запрос можно получить до 100 событий.');
  const [beforeTime, beforeId] = readCursor(req.query.before);

  const result = await pool.query<{ id: string; cursorTime: string }>(`
    SELECT id::text, occurred_at AS "occurredAt", actor_id AS "actorId", actor_name AS "actorName",
           action, entity_type AS "entityType", entity_id AS "entityId", details,
           tableoid::regclass::text AS partition,
           to_char(occurred_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "cursorTime"
    FROM audit_events
    WHERE ($1::date IS NULL OR occurred_at >= ($1::date::timestamp AT TIME ZONE 'Europe/Minsk'))
      AND ($2::date IS NULL OR occurred_at < (($2::date + 1)::timestamp AT TIME ZONE 'Europe/Minsk'))
      AND ($3::text IS NULL OR action = $3)
      AND ($4::timestamptz IS NULL OR (occurred_at, id) < ($4::timestamptz, $5::bigint))
    ORDER BY occurred_at DESC, audit_events.id DESC
    LIMIT $6`, [from, to, action, beforeTime, beforeId, limit + 1]);

  const rows = result.rows.slice(0, limit);
  const last = rows.at(-1);
  const nextCursor = result.rows.length > limit && last
    ? Buffer.from(`${last.cursorTime}|${last.id}`).toString('base64url')
    : null;
  res.json({ events: rows.map(({ cursorTime, ...event }) => event), nextCursor });
});
