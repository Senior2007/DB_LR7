import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt, 64) as Buffer;
  return `${salt.toString('hex')}:${key.toString('hex')}`;
}

export async function matchesPassword(password: string, hash: string): Promise<boolean> {
  const [hexSalt, hexKey] = hash.split(':');
  const key = await derive(password, Buffer.from(hexSalt, 'hex'), 64) as Buffer;
  return timingSafeEqual(key, Buffer.from(hexKey, 'hex'));
}
