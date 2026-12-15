import type { Request } from 'express';

export class HttpError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function body(req: Request): Record<string, unknown> {
  if (!req.is('application/json') || !req.body || Array.isArray(req.body) || typeof req.body !== 'object') {
    throw new HttpError(400, 'Ожидался объект JSON.');
  }
  return req.body;
}

export function text(value: unknown, label: string, max: number, required = true): string {
  if (typeof value !== 'string' || value.includes('\0')) throw new HttpError(400, `Проверьте поле «${label}».`);
  const normalized = value.trim();
  if ((required && !normalized) || normalized.length > max) {
    throw new HttpError(400, `Проверьте поле «${label}» (до ${max} символов).`);
  }
  return normalized;
}

export function id(value: unknown): number {
  const parsed = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
  if (typeof parsed !== 'number' || !Number.isInteger(parsed) || parsed < 1 || parsed > 2_147_483_647) {
    throw new HttpError(400, 'Некорректный идентификатор.');
  }
  return parsed;
}

export function username(value: unknown): string {
  const normalized = text(value, 'Логин', 32).toLowerCase();
  if (!/^[a-z0-9._-]{3,32}$/.test(normalized)) {
    throw new HttpError(400, 'Логин должен содержать от 3 до 32 латинских букв, цифр или знаков . _ -.');
  }
  return normalized;
}

export function password(value: unknown, minLength: number): string {
  if (typeof value !== 'string' || value.length < minLength || value.length > 128) {
    throw new HttpError(400, `Пароль должен содержать от ${minLength} до 128 символов.`);
  }
  return value;
}

export function calendarDate(value: unknown): string {
  if (typeof value !== 'string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) {
    throw new HttpError(400, 'Укажите дату в формате ГГГГ-ММ-ДД.');
  }
  const date = new Date(`${value}T00:00:00Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new HttpError(400, 'Такой даты нет.');
  }
  return value;
}
