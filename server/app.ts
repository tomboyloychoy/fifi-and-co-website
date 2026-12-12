import express from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import multer from 'multer';
import { fileTypeFromBuffer } from 'file-type';
import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { Store, HttpError } from './store.js';
import type { Config } from './config.js';
import { createMailer } from './mail.js';

const hash = (token: string) => createHash('sha256').update(token).digest('hex');
export function createApp(config: Config) {
  mkdirSync(config.DATA_DIR, { recursive: true });
  const uploads = path.join(config.DATA_DIR, 'uploads');
  mkdirSync(uploads, { recursive: true });
  const store = new Store(path.join(config.DATA_DIR, 'store.sqlite'));
  const app = express();
  const flushMail = createMailer(store, config);
  const passwordSalt = randomBytes(32);
  const passwordHash = scryptSync(config.ADMIN_PASSWORD || randomBytes(32).toString('hex'), passwordSalt, 64);
  app.disable('x-powered-by');
  app.use(helmet({ contentSecurityPolicy: config.NODE_ENV === 'development' ? false : {
    directives: { defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'"], imgSrc: ["'self'", 'data:'], mediaSrc: ["'self'"], connectSrc: ["'self'"], upgradeInsecureRequests: null },
  } }));
  app.use(express.json({ limit: '100kb' }));
  app.use('/api', (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      const origin = req.get('origin');
      if (origin && origin !== `${config.NODE_ENV === 'production' ? 'https' : req.protocol}://${req.get('host')}`) return next(new HttpError(403, 'Cross-site requests are not allowed.'));
      if (req.get('sec-fetch-site') === 'cross-site') return next(new HttpError(403, 'Cross-site requests are not allowed.'));
      if (!req.is('application/json') && !req.is('multipart/form-data')) return next(new HttpError(415, 'Use JSON or a media upload.'));
    }
    next();
  });
  const requireAdmin: express.RequestHandler = (req, _res, next) => {
    const token = req.headers.cookie?.split(';').map(c => c.trim()).find(c => c.startsWith('admin_session='))?.slice(14);
    if (!token || !store.db.prepare('SELECT token FROM sessions WHERE token=? AND expires>?').get(hash(token), Date.now())) {
      return next(new HttpError(401, 'Please sign in as administrator.'));
    }
    next();
  };
  app.get('/api/config', (_req, res) => res.json({
    name: config.STORE_NAME, venmo: config.VENMO_HANDLE,
    checkoutEnabled: Boolean(config.VENMO_HANDLE), mailMode: config.MAIL_MODE,
  }));
  app.get('/api/products', (_req, res) => res.json(store.products()));
  app.post('/api/admin/login', rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false }), (req, res) => {
    const { password } = z.object({ password: z.string().max(1024) }).parse(req.body);
    if (!config.ADMIN_PASSWORD) throw new HttpError(503, 'Set ADMIN_PASSWORD (at least 12 characters) on the server to enable administration.');
    if (!timingSafeEqual(scryptSync(password, passwordSalt, 64), passwordHash)) throw new HttpError(401, 'Incorrect admin password.');
    const token = randomBytes(32).toString('hex');
    store.db.prepare('DELETE FROM sessions WHERE expires<?').run(Date.now());
    store.db.prepare('INSERT INTO sessions VALUES (?,?)').run(hash(token), Date.now() + 8 * 60 * 60 * 1000);
    res.cookie('admin_session', token, { httpOnly: true, sameSite: 'strict', secure: config.NODE_ENV === 'production', maxAge: 8 * 60 * 60 * 1000, path: '/api/admin' });
    res.json({ ok: true });
  });
  app.use('/api/admin', requireAdmin);
  app.get('/api/admin/session', (_req, res) => res.json({ ok: true }));
  app.post('/api/admin/logout', (req, res) => {
    const token = req.headers.cookie?.split(';').map(c => c.trim()).find(c => c.startsWith('admin_session='))?.slice(14);
    if (token) store.db.prepare('DELETE FROM sessions WHERE token=?').run(hash(token));
    res.clearCookie('admin_session', { path: '/api/admin' });
    res.json({ ok: true });
  });
  app.post('/api/admin/products', (req, res) => res.status(201).json(store.saveProduct(req.body)));
  app.put('/api/admin/products/:id', (req, res) => {
    const id = z.uuid().parse(req.params.id);
    z.object({ expectedStock: z.number().int().min(0) }).parse(req.body);
    if (!store.products().some(p => p.id === id)) throw new HttpError(404, 'Product not found.');
    res.json(store.saveProduct(req.body, id));
  });
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 30 * 1024 * 1024, files: 1, fields: 0 } });
  app.post('/api/admin/media', upload.single('file'), async (req, res) => {
    if (!req.file) throw new HttpError(400, 'Choose an image or video.');
    const type = await fileTypeFromBuffer(req.file.buffer);
    if (!type || !['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm'].includes(type.mime)) {
      throw new HttpError(400, 'Supported media: JPG, PNG, WebP, MP4, or WebM, up to 30 MB.');
    }
    const id = randomUUID();
    const filename = `${id}.${type.ext}`;
    await writeFile(path.join(uploads, filename), req.file.buffer, { flag: 'wx' });
    const media = { id, url: `/media/${filename}`, kind: type.mime.startsWith('image/') ? 'image' : 'video' };
    store.db.prepare('INSERT INTO media VALUES (?,?,?)').run(id, media.url, media.kind);
    res.status(201).json(media);
  });
  app.get('/api/admin/orders', (_req, res) => res.json(store.orders()));
  app.post('/api/admin/orders/:id/status', (req, res) => {
    const { status } = z.object({ status: z.enum(['confirmed', 'cancelled']) }).parse(req.body);
    res.json(store.transition(z.uuid().parse(req.params.id), status));
  });
  app.post('/api/admin/orders/:id/retry-email', (req, res) => {
    const order = store.order(z.uuid().parse(req.params.id));
    if (order.notification === 'sent' || order.notification === 'captured') throw new HttpError(409, 'This notification was already delivered or captured.');
    store.db.prepare("UPDATE outbox SET status='queued',attempts=0,error=NULL WHERE order_id=?").run(order.id);
    res.json({ ok: true });
  });
  app.post('/api/orders', rateLimit({ windowMs: 60 * 1000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false }), (req, res) => {
    if (!config.VENMO_HANDLE) throw new HttpError(503, 'Checkout is unavailable until the shop configures its Venmo handle.');
    const order = store.checkout(req.body);
    res.status(201).json({ reference: order.reference, total: order.total, status: order.status });
  });
  app.use('/media', express.static(uploads, { dotfiles: 'deny', immutable: true, maxAge: '1y' }));
  app.use('/api', (_req, _res, next) => next(new HttpError(404, 'API endpoint not found.')));
  const errorHandler: express.ErrorRequestHandler = (error, _req, res, _next) => {
    if (error instanceof HttpError) { res.status(error.status).json({ error: error.message }); return; }
    if (error instanceof z.ZodError) { res.status(400).json({ error: error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('; ') }); return; }
    if (error instanceof multer.MulterError) { res.status(400).json({ error: `Upload rejected: ${error.message}. Maximum file size is 30 MB.` }); return; }
    if (error instanceof SyntaxError && 'body' in error) { res.status(400).json({ error: 'Invalid JSON request.' }); return; }
    console.error('Request failed:', error);
    res.status(500).json({ error: 'An unexpected server error occurred. Please try again or contact the shop.' });
  };
  return { app, store, flushMail, errorHandler };
}
