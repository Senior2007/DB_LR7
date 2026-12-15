import express from 'express';
import type { ErrorRequestHandler } from 'express';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { adminRoutes } from './admin.ts';
import { authRoutes, requireSession } from './auth.ts';
import { catalogueRoutes } from './catalogue.ts';
import { pool } from './db.ts';
import { HttpError } from './http.ts';

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '16kb' }));
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  next();
});

const api = express.Router();
api.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});
api.use('/auth', authRoutes);
api.use(requireSession);
api.use(catalogueRoutes);
api.use(adminRoutes);
api.use((_req, _res, next) => next(new HttpError(404, 'Такого запроса нет.')));
app.use('/api', api);

const webDirectory = resolve('dist/web');
const index = resolve(webDirectory, 'index.html');
if (existsSync(index)) {
  app.use(express.static(webDirectory));
  app.get('/{*path}', (_req, res) => res.sendFile(index));
} else {
  app.get('/', (_req, res) => res.send('API «Точки проката». Откройте веб-интерфейс через npm run dev.'));
}

const uniqueMessages: Record<string, string> = {
  app_users_username_key: 'Такой логин уже занят.',
  equipment_items_inventory_code_key: 'Этот инвентарный номер уже используется.',
  loans_one_open_per_item_idx: 'Позиция уже выдана.',
};

const handleError: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) return next(error);
  if (error instanceof HttpError) return res.status(error.status).json({ error: error.message });
  if (error.type === 'entity.parse.failed') return res.status(400).json({ error: 'Ошибка в формате JSON.' });
  if (error.type === 'entity.too.large') return res.status(413).json({ error: 'Слишком большой запрос.' });
  if (error.code === '23505') {
    return res.status(409).json({ error: uniqueMessages[error.constraint] ?? 'Такая запись уже существует.' });
  }
  if (error.code === '23503') {
    const message = error.constraint === 'loans_equipment_id_fkey'
      ? 'У позиции есть история выдач. Её можно перенести в архив.'
      : 'Связанная запись недоступна. Обновите страницу и повторите действие.';
    return res.status(409).json({ error: message });
  }
  if (error.code === '23514' || error.code === '22008') {
    return res.status(400).json({ error: 'Проверьте значения полей и даты.' });
  }
  console.error(error);
  res.status(500).json({ error: 'Запрос не выполнен. Проверьте подключение к базе данных.' });
};
app.use(handleError);

const host = '127.0.0.1';
const port = Number(process.env.PORT ?? 3000);

try {
  const { rows } = await pool.query<{ ready: boolean }>(`SELECT to_regclass('audit_events') IS NOT NULL AS ready`);
  if (!rows[0].ready) throw new Error('Схема базы не создана. Выполните npm run db:migrate.');
  const server = app.listen(port, host, () => console.log(`Точка проката: http://${host}:${port}`));
  server.on('error', async (error) => {
    console.error('HTTP-сервер:', error.message);
    process.exitCode = 1;
    await pool.end();
  });
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => server.close(() => void pool.end()));
  }
} catch (error) {
  console.error('Не удалось запустить приложение:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
  await pool.end();
}
