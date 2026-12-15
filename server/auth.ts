import { createHash, randomBytes } from 'node:crypto';
import express from 'express';
import type { Request, Response } from 'express';
import { audit } from './audit.ts';
import { pool, transaction } from './db.ts';
import { body, HttpError, password, username } from './http.ts';
import { matchesPassword } from './passwords.ts';

export type User = {
  id: number;
  username: string;
  displayName: string;
  role: 'admin' | 'member';
  createdAt: Date;
};

const cookie = 'prokat_session';
const cookieOptions = {
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: process.env.COOKIE_SECURE === '1',
  path: '/',
};
const lifetimeMs = 12 * 60 * 60 * 1000;
const dummyHash = `${'0'.repeat(32)}:${'0'.repeat(128)}`;

function digest(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function sessionHash(req: Request): string | null {
  const cookies = req.headers.cookie?.split(';') ?? [];
  const entry = cookies.map((value) => value.trim()).find((value) => value.startsWith(`${cookie}=`));
  const token = entry?.slice(cookie.length + 1);
  return token && /^[a-f0-9]{64}$/.test(token) ? digest(token) : null;
}

async function findUser(req: Request) {
  const hash = sessionHash(req);
  if (!hash) return null;
  const result = await pool.query<User>(`
    SELECT u.id, u.username, u.display_name AS "displayName", u.role, u.created_at AS "createdAt"
    FROM sessions s JOIN app_users u ON u.id = s.user_id
    WHERE s.token_hash = $1 AND s.expires_at > now()`, [hash]);
  return result.rows[0] ?? null;
}

export function currentUser(res: Response): User {
  const user = res.locals.user as User | undefined;
  if (!user) throw new HttpError(401, 'Войдите в систему.');
  return user;
}

export function administrator(res: Response): User {
  const user = currentUser(res);
  if (user.role !== 'admin') throw new HttpError(403, 'Это действие доступно администратору.');
  return user;
}

export const authRoutes = express.Router();

authRoutes.get('/me', async (req, res) => {
  res.json({ user: await findUser(req) });
});

authRoutes.post('/login', async (req, res) => {
  const input = body(req);
  const login = username(input.username);
  const secret = password(input.password, 1);
  const result = await pool.query<User & { passwordHash: string }>(`
    SELECT id, username, display_name AS "displayName", role, created_at AS "createdAt",
           password_hash AS "passwordHash"
    FROM app_users WHERE username = $1`, [login]);
  const account = result.rows[0];
  const matches = await matchesPassword(secret, account?.passwordHash ?? dummyHash);
  if (!account || !matches) {
    await audit(pool, { id: null, displayName: login }, 'auth.login_failed', { type: 'user', id: null });
    throw new HttpError(401, 'Неверный логин или пароль.');
  }

  const token = randomBytes(32).toString('hex');
  const user = await transaction(async (client) => {
    const locked = await client.query<User>(`
      SELECT id, username, display_name AS "displayName", role, created_at AS "createdAt"
      FROM app_users WHERE id = $1 FOR KEY SHARE`, [account.id]);
    const actor = locked.rows[0];
    if (!actor) throw new HttpError(401, 'Неверный логин или пароль.');
    await client.query('DELETE FROM sessions WHERE expires_at <= now()');
    const oldHash = sessionHash(req);
    if (oldHash) await client.query('DELETE FROM sessions WHERE token_hash = $1', [oldHash]);
    await client.query(`
      INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)`,
      [digest(token), actor.id, new Date(Date.now() + lifetimeMs)]);
    await audit(client, actor, 'auth.login', { type: 'user', id: actor.id });
    return actor;
  });
  res.cookie(cookie, token, { ...cookieOptions, maxAge: lifetimeMs }).json({ user });
});

authRoutes.post('/logout', async (req, res) => {
  const hash = sessionHash(req);
  if (hash) {
    await transaction(async (client) => {
      const result = await client.query<{ id: number; displayName: string }>(`
        DELETE FROM sessions s USING app_users u
        WHERE s.token_hash = $1 AND s.user_id = u.id
        RETURNING u.id, u.display_name AS "displayName"`, [hash]);
      const actor = result.rows[0];
      if (actor) await audit(client, actor, 'auth.logout', { type: 'user', id: actor.id });
    });
  }
  res.clearCookie(cookie, cookieOptions).sendStatus(204);
});

export const requireSession: express.RequestHandler = async (req, res, next) => {
  const user = await findUser(req);
  if (!user) throw new HttpError(401, 'Войдите в систему.');
  res.locals.user = user;
  next();
};
