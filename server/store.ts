import { DatabaseSync } from 'node:sqlite';
import { createHash, randomUUID } from 'node:crypto';
import type { Checkout, Order, Product } from '../src/shared.js';
import { z } from 'zod';

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
const text = (max: number) => z.string().trim().min(1).max(max);
export const productSchema = z.object({
  sku: text(80), name: text(160), description: z.string().trim().max(4000),
  price: z.number().int().min(1).max(100_000_000),
  stock: z.number().int().min(0).max(1_000_000),
  expectedStock: z.number().int().min(0).optional(),
  media: z.array(z.string().uuid()).max(12),
});
export const checkoutSchema = z.object({
  reference: z.string().uuid(),
  expectedTotal: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
  customer: z.object({ name: text(160), email: z.email().max(254), phone: text(50), address: z.string().trim().max(1000).default('') }),
  fulfillment: z.enum(['delivery', 'shipping']),
  items: z.array(z.object({ productId: z.string().uuid(), quantity: z.number().int().min(1).max(1000) })).min(1).max(100),
});

export class Store {
  db: DatabaseSync;
  constructor(filename: string) {
    this.db = new DatabaseSync(filename);
    this.db.exec(`
      PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS products (
        id TEXT PRIMARY KEY, sku TEXT NOT NULL UNIQUE COLLATE NOCASE,
        name TEXT NOT NULL, description TEXT NOT NULL, price INTEGER NOT NULL CHECK(price>0),
        stock INTEGER NOT NULL CHECK(stock>=0), media TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS media (id TEXT PRIMARY KEY, url TEXT NOT NULL, kind TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS orders (
        id TEXT PRIMARY KEY, reference TEXT NOT NULL UNIQUE, fingerprint TEXT NOT NULL,
        payload TEXT NOT NULL, status TEXT NOT NULL, created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS outbox (
        order_id TEXT PRIMARY KEY REFERENCES orders(id), status TEXT NOT NULL DEFAULT 'queued',
        error TEXT, attempts INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, expires INTEGER NOT NULL);
    `);
  }
  transaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try { const result = fn(); this.db.exec('COMMIT'); return result; }
    catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }
  products(): Product[] {
    return this.db.prepare('SELECT * FROM products ORDER BY rowid DESC').all().map(row => ({
      id: String(row.id), sku: String(row.sku), name: String(row.name), description: String(row.description),
      price: Number(row.price), stock: Number(row.stock), media: JSON.parse(String(row.media)),
    }));
  }
  saveProduct(input: unknown, id: string = randomUUID()): Product {
    const value = productSchema.parse(input);
    return this.transaction(() => {
      if (value.expectedStock !== undefined) {
        const current = this.db.prepare('SELECT stock FROM products WHERE id=?').get(id);
        if (!current || current.stock !== value.expectedStock) throw new HttpError(409, 'Stock changed while you were editing. Refresh the product and try again.');
      }
      const duplicate = this.db.prepare('SELECT id FROM products WHERE sku=? AND id<>?').get(value.sku, id);
      if (duplicate) throw new HttpError(409, 'Product ID is already in use.');
      const media = value.media.map(mediaId => {
        const row = this.db.prepare('SELECT * FROM media WHERE id=?').get(mediaId);
        if (!row) throw new HttpError(400, 'An attached media file does not exist.');
        return { id: String(row.id), url: String(row.url), kind: String(row.kind) };
      });
      this.db.prepare(`INSERT INTO products VALUES (?,?,?,?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET sku=excluded.sku,name=excluded.name,description=excluded.description,
        price=excluded.price,stock=excluded.stock,media=excluded.media`)
        .run(id, value.sku, value.name, value.description, value.price, value.stock, JSON.stringify(media));
      return this.products().find(p => p.id === id)!;
    });
  }
  order(id: string): Order {
    const row = this.db.prepare(`SELECT o.*, b.status AS notification, b.error AS notification_error
      FROM orders o JOIN outbox b ON b.order_id=o.id WHERE o.id=?`).get(id);
    if (!row) throw new HttpError(404, 'Order not found.');
    return { ...JSON.parse(String(row.payload)), status: row.status, notification: row.notification, notificationError: row.notification_error };
  }
  orders(): Order[] {
    return this.db.prepare('SELECT id FROM orders ORDER BY created_at DESC').all().map(r => this.order(String(r.id)));
  }
  checkout(input: unknown): Order {
    const value: Checkout = checkoutSchema.parse(input);
    if (new Set(value.items.map(i => i.productId)).size !== value.items.length) throw new HttpError(400, 'Combine duplicate cart items.');
    const canonical = { ...value, items: [...value.items].sort((a, b) => a.productId.localeCompare(b.productId)) };
    const fingerprint = createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
    return this.transaction(() => {
      const prior = this.db.prepare('SELECT id,fingerprint FROM orders WHERE reference=?').get(value.reference);
      if (prior) {
        if (prior.fingerprint !== fingerprint) throw new HttpError(409, 'This payment reference was already used for a different order.');
        return this.order(String(prior.id));
      }
      const products = this.products();
      const items = value.items.map(item => {
        const product = products.find(p => p.id === item.productId);
        if (!product || product.stock < item.quantity) throw new HttpError(409, `${product?.name ?? 'A product'} is no longer available in that quantity. If you already paid, contact the shop.`);
        this.db.prepare('UPDATE products SET stock=stock-? WHERE id=?').run(item.quantity, item.productId);
        return { productId: product.id, sku: product.sku, name: product.name, price: product.price, quantity: item.quantity };
      });
      const subtotal = items.reduce((sum, i) => sum + i.price * i.quantity, 0);
      const shipping = value.fulfillment === 'shipping' ? 600 : 0;
      if (value.expectedTotal !== subtotal + shipping) throw new HttpError(409, 'Product prices have changed. If you already paid, contact the shop. Otherwise refresh your bag before paying.');
      const order = { id: randomUUID(), ...value, items, subtotal, shipping, total: subtotal + shipping, status: 'pending', createdAt: new Date().toISOString() };
      this.db.prepare('INSERT INTO orders VALUES (?,?,?,?,?,?)').run(order.id, value.reference, fingerprint, JSON.stringify(order), order.status, order.createdAt);
      this.db.prepare('INSERT INTO outbox(order_id) VALUES (?)').run(order.id);
      return this.order(order.id);
    });
  }
  transition(id: string, status: 'confirmed' | 'cancelled') {
    return this.transaction(() => {
      const order = this.order(id);
      if (order.status === status) return order;
      if (order.status !== 'pending') throw new HttpError(409, 'Only pending orders can be changed.');
      if (status === 'cancelled') for (const item of order.items) {
        this.db.prepare('UPDATE products SET stock=stock+? WHERE id=?').run(item.quantity, item.productId);
      }
      this.db.prepare('UPDATE orders SET status=? WHERE id=?').run(status, id);
      return this.order(id);
    });
  }
}
