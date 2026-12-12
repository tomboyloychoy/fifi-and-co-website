import 'dotenv/config';
import path from 'node:path';
import { z } from 'zod';

const schema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  HOST: z.string().default('127.0.0.1'),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATA_DIR: z.string().default('./data'),
  STORE_NAME: z.string().default('Fifi & Co.'),
  VENMO_HANDLE: z.string().default(''),
  ADMIN_PASSWORD: z.string().default(''),
  ADMIN_EMAIL: z.union([z.email(), z.literal('')]).default(''),
  MAIL_MODE: z.enum(['smtp', 'capture']).default('capture'),
  SMTP_HOST: z.string().default(''),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  SMTP_SECURE: z.enum(['true', 'false']).default('false'),
  SMTP_USER: z.string().default(''),
  SMTP_PASS: z.string().default(''),
  MAIL_FROM: z.union([z.email(), z.literal('')]).default(''),
});

export type Config = ReturnType<typeof loadConfig>;
export function loadConfig(env: NodeJS.ProcessEnv = process.env) {
  const c = schema.parse(env);
  const venmo = c.VENMO_HANDLE.replace(/^@/, '');
  if (venmo && !/^[a-zA-Z0-9_-]{1,30}$/.test(venmo)) throw new Error('VENMO_HANDLE must be a valid Venmo username.');
  if (c.ADMIN_PASSWORD && c.ADMIN_PASSWORD.length < 12) throw new Error('ADMIN_PASSWORD must contain at least 12 characters.');
  if (c.NODE_ENV === 'production' && (!c.ADMIN_PASSWORD || c.MAIL_MODE !== 'smtp' || !venmo)) {
    throw new Error('Production requires ADMIN_PASSWORD, VENMO_HANDLE, and MAIL_MODE=smtp.');
  }
  if (c.MAIL_MODE === 'smtp' && (!c.SMTP_HOST || !c.ADMIN_EMAIL || !c.MAIL_FROM)) {
    throw new Error('SMTP mode requires SMTP_HOST, ADMIN_EMAIL, and MAIL_FROM.');
  }
  return { ...c, DATA_DIR: path.resolve(c.DATA_DIR), VENMO_HANDLE: venmo };
}
