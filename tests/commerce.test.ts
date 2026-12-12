import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { createApp } from '../server/app.js';
import { loadConfig } from '../server/config.js';
import { stockMessage } from '../src/shared.js';
import type { Product } from '../src/shared.js';

const cleanup: (() => void)[] = [];
afterEach(() => { for (const fn of cleanup.splice(0)) fn(); });
function setup(overrides: NodeJS.ProcessEnv = {}) {
  const directory = mkdtempSync(path.join(tmpdir(), 'fifi-test-'));
  const config = loadConfig({
    NODE_ENV: 'test', DATA_DIR: directory, ADMIN_PASSWORD: 'test-password-123456',
    VENMO_HANDLE: 'test-shop', MAIL_MODE: 'capture', ...overrides,
  });
  const context = createApp(config);
  context.app.use(context.errorHandler);
  cleanup.push(() => { context.store.db.close(); rmSync(directory, { recursive: true, force: true }); });
  const product = context.store.saveProduct({ sku: 'TEST-001', name: 'Lovely cup', description: 'A little joy', price: 1800, stock: 5, media: [] });
  const order = (quantity = 1, extra = {}) => ({
    reference: randomUUID(), expectedTotal: product.price * quantity,
    customer: { name: 'Test Guest', email: 'guest@example.com', phone: '555-0100', address: '' },
    fulfillment: 'delivery', items: [{ productId: product.id, quantity }], ...extra,
  });
  return { ...context, directory, config, product, order };
}
async function login(app: ReturnType<typeof createApp>['app']) {
  const agent = request.agent(app);
  await agent.post('/api/admin/login').send({ password: 'test-password-123456' }).expect(200);
  return agent;
}

test('low stock is shown only for one through four, with zero sold out', () => {
  assert.equal(stockMessage(0), 'Sold out');
  assert.equal(stockMessage(1), 'Order soon, only 1 items left');
  assert.equal(stockMessage(4), 'Order soon, only 4 items left');
  assert.equal(stockMessage(5), 'In stock');
});

test('checkout computes shipping, accepts absent address, snapshots prices, reserves and deduplicates', async () => {
  const { app, store, product, order } = setup();
  const payload = order(2, { fulfillment: 'shipping', expectedTotal: 4200 });
  const first = await request(app).post('/api/orders').send(payload).expect(201);
  assert.equal(first.body.total, 4200);
  await request(app).post('/api/orders').send(payload).expect(201);
  assert.equal(store.products()[0].stock, 3);
  assert.equal(store.orders().length, 1);
  assert.equal(store.orders()[0].customer.address, '');
  assert.equal(store.db.prepare('SELECT COUNT(*) AS count FROM outbox').get()?.count, 1);
  store.saveProduct({ ...product, price: 2200, stock: 3, media: [] }, product.id);
  assert.equal(store.orders()[0].items[0].price, 1800);
  await request(app).post('/api/orders').send({ ...payload, customer: { ...payload.customer, name: 'Different guest' } }).expect(409);
});

test('insufficient stock rolls back earlier line reservations and creates no order', () => {
  const { store, product, order } = setup();
  const other = store.saveProduct({ sku: 'SECOND', name: 'Plate', description: '', price: 500, stock: 0, media: [] });
  assert.throws(() => store.checkout(order(1, { expectedTotal: 2300, items: [{ productId: product.id, quantity: 1 }, { productId: other.id, quantity: 1 }] })), /no longer available/);
  assert.equal(store.products().find(p => p.id === product.id)?.stock, 5);
  assert.equal(store.orders().length, 0);
});

test('competing requests cannot oversell the last item', async () => {
  const { app, store, order, product } = setup();
  store.saveProduct({ ...product, stock: 1, media: [] }, product.id);
  const results = await Promise.all([request(app).post('/api/orders').send(order()), request(app).post('/api/orders').send(order())]);
  assert.deepEqual(results.map(r => r.status).sort(), [201, 409]);
  assert.equal(store.products()[0].stock, 0);
  assert.equal(store.orders().length, 1);
});

test('server rejects changed prices, duplicate cart lines and negative or fractional quantities', async () => {
  const { app, store, order, product } = setup();
  await request(app).post('/api/orders').send(order(1, { expectedTotal: 1 })).expect(409);
  await request(app).post('/api/orders').send(order(1, { items: [{ productId: product.id, quantity: 1 }, { productId: product.id, quantity: 1 }] })).expect(400);
  for (const quantity of [-1, 0, 1.5]) await request(app).post('/api/orders').send(order(quantity)).expect(400);
  assert.equal(store.products()[0].stock, 5);
  assert.equal(store.orders().length, 0);
});

test('confirmation does not deduct twice and cancellation restores once', () => {
  const { store, order } = setup();
  const first = store.checkout(order());
  store.transition(first.id, 'confirmed');
  store.transition(first.id, 'confirmed');
  assert.equal(store.products()[0].stock, 4);
  assert.throws(() => store.transition(first.id, 'cancelled'), /Only pending/);
  const second = store.checkout(order(2));
  assert.equal(store.products()[0].stock, 2);
  store.transition(second.id, 'cancelled');
  store.transition(second.id, 'cancelled');
  assert.equal(store.products()[0].stock, 4);
});

test('admin requires authentication, rejects cross-site mutation, and invalidates logout', async () => {
  const { app } = setup();
  await request(app).get('/api/admin/orders').expect(401);
  await request(app).post('/api/admin/products').send({}).expect(401);
  await request(app).post('/api/admin/login').send({ password: 'wrong-password' }).expect(401);
  const agent = await login(app);
  await agent.get('/api/admin/orders').expect(200);
  await agent.post('/api/admin/products').set('Origin', 'https://evil.example').send({}).expect(403);
  await agent.post('/api/admin/logout').send({}).expect(200);
  await agent.get('/api/admin/orders').expect(401);
});

test('login is rate limited', async () => {
  const { app } = setup();
  for (let i = 0; i < 10; i++) await request(app).post('/api/admin/login').send({ password: 'wrong' }).expect(401);
  await request(app).post('/api/admin/login').send({ password: 'wrong' }).expect(429);
});

test('admin can upload real image bytes, attach media, edit products, and cannot duplicate product IDs', async () => {
  const { app, product, directory, store } = setup();
  const agent = await login(app);
  await agent.post('/api/admin/media').attach('file', Buffer.from('<script>bad</script>'), { filename: 'fake.png', contentType: 'image/png' }).expect(400);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aLsQAAAAASUVORK5CYII=', 'base64');
  const mediaResponse = await agent.post('/api/admin/media').attach('file', png, 'real.png').expect(201);
  assert.equal(mediaResponse.body.kind, 'image');
  await request(app).get(mediaResponse.body.url).expect('Content-Type', /image\/png/).expect(200);
  const response = await agent.post('/api/admin/products').send({ sku: 'NEW', name: 'New product', description: '', price: 2500, stock: 4, media: [mediaResponse.body.id] }).expect(201);
  const saved: Product = response.body;
  assert.equal(saved.media.length, 1);
  await agent.put(`/api/admin/products/${saved.id}`).send({ ...saved, expectedStock: saved.stock, sku: product.sku.toLowerCase(), media: [] }).expect(409);
  await agent.put(`/api/admin/products/${saved.id}`).send({ ...saved, expectedStock: saved.stock, stock: 2, media: saved.media.map(m => m.id) }).expect(200);
  assert.equal(readdirSync(path.join(directory, 'uploads')).length, 1);
  assert.equal(store.products().find(p => p.id === saved.id)?.stock, 2);
});

test('oversized uploads are rejected explicitly', async () => {
  const { app } = setup();
  const agent = await login(app);
  const response = await agent.post('/api/admin/media').attach('file', Buffer.alloc(30 * 1024 * 1024 + 1), 'too-large.mp4').expect(400);
  assert.match(response.body.error, /30 MB/);
});

test('stale admin stock edits cannot undo a guest reservation', async () => {
  const { app, product, order, store } = setup();
  const agent = await login(app);
  await request(app).post('/api/orders').send(order()).expect(201);
  await agent.put(`/api/admin/products/${product.id}`).send({ ...product, expectedStock: product.stock, media: [] }).expect(409);
  assert.equal(store.products()[0].stock, 4);
});

test('development capture persists a real email and never labels it sent', async () => {
  const { store, order, flushMail, directory } = setup();
  const saved = store.checkout(order());
  await flushMail();
  assert.equal(store.order(saved.id).notification, 'captured');
  const eml = readFileSync(path.join(directory, 'mail', `${saved.id}.eml`), 'utf8');
  assert.match(eml.replace(/\r\n[ \t]+/g, ' '), /waiting for payment confirmation/);
  assert.match(eml, /guest@example.com/);
  await flushMail();
  assert.equal(store.db.prepare('SELECT attempts FROM outbox').get()?.attempts, 1);
});

test('SMTP failure leaves order pending and notification retryable', async () => {
  const { store, app, order, flushMail } = setup({ MAIL_MODE: 'smtp', SMTP_HOST: '127.0.0.1', SMTP_PORT: '1', MAIL_FROM: 'shop@example.com', ADMIN_EMAIL: 'admin@example.com' });
  const saved = store.checkout(order());
  await flushMail();
  assert.equal(store.order(saved.id).status, 'pending');
  assert.equal(store.order(saved.id).notification, 'failed');
  const agent = await login(app);
  await agent.post(`/api/admin/orders/${saved.id}/retry-email`).send({}).expect(200);
  assert.equal(store.order(saved.id).notification, 'queued');
  assert.equal(store.db.prepare('SELECT attempts FROM outbox').get()?.attempts, 0);
});

test('unconfigured Venmo blocks checkout and production refuses capture mode', async () => {
  const { app, order } = setup({ VENMO_HANDLE: '' });
  await request(app).post('/api/orders').send(order()).expect(503);
  assert.throws(() => loadConfig({ NODE_ENV: 'production' }), /Production requires/);
});

test('products and orders survive reopening SQLite', () => {
  const { store, order, directory } = setup();
  const saved = store.checkout(order());
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
  const reopened = new DatabaseSync(path.join(directory, 'store.sqlite'));
  try {
    assert.equal(reopened.prepare('SELECT status FROM orders WHERE id=?').get(saved.id)?.status, 'pending');
    assert.equal(reopened.prepare('SELECT stock FROM products').get()?.stock, 4);
  } finally { reopened.close(); }
});
