import nodemailer from 'nodemailer';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Config } from './config.js';
import type { Store } from './store.js';
import { money } from '../src/shared.js';

export function createMailer(store: Store, config: Config) {
  const transport = config.MAIL_MODE === 'capture'
    ? nodemailer.createTransport({ streamTransport: true, buffer: true, newline: 'windows' })
    : nodemailer.createTransport({
      host: config.SMTP_HOST, port: config.SMTP_PORT, secure: config.SMTP_SECURE === 'true',
      ...(config.SMTP_USER ? { auth: { user: config.SMTP_USER, pass: config.SMTP_PASS } } : {}),
      connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000,
    });
  let busy = false;
  return async function flush() {
    if (busy) return;
    busy = true;
    try {
      const rows = store.db.prepare("SELECT order_id FROM outbox WHERE status IN ('queued','failed') AND attempts<10").all();
      for (const row of rows) {
        const order = store.order(String(row.order_id));
        try {
          const result = await transport.sendMail({
            from: config.MAIL_FROM || 'shop@localhost', to: config.ADMIN_EMAIL || 'admin@localhost',
            messageId: `<order-${order.id}@fifi.local>`,
            subject: `Order ${order.reference} - waiting for payment confirmation`,
            text: [
              `${config.STORE_NAME}: a customer reports sending Venmo payment. Verify payment manually.`,
              `Reference / Venmo note: ${order.reference}`, `Total: ${money(order.total)}`,
              `Customer: ${order.customer.name}`, `Email: ${order.customer.email}`, `Phone: ${order.customer.phone}`,
              `Fulfillment: ${order.fulfillment}`, `Address: ${order.customer.address || '(not supplied; follow up if shipping)'}`,
              ...order.items.map(i => `${i.sku} | ${i.name} x ${i.quantity} @ ${money(i.price)}`),
              `Shipping: ${money(order.shipping)}`, 'Open the admin portal to confirm payment or cancel the order.',
            ].join('\n'),
          });
          if (config.MAIL_MODE === 'capture') {
            if (!('message' in result) || !Buffer.isBuffer(result.message)) throw new Error('Email capture did not produce a message buffer.');
            const directory = path.join(config.DATA_DIR, 'mail');
            await mkdir(directory, { recursive: true });
            await writeFile(path.join(directory, `${order.id}.eml`), result.message);
          }
          store.db.prepare('UPDATE outbox SET status=?,error=NULL,attempts=attempts+1 WHERE order_id=?')
            .run(config.MAIL_MODE === 'capture' ? 'captured' : 'sent', order.id);
        } catch (error) {
          console.error(`Order notification failed (${order.id}):`, error);
          store.db.prepare("UPDATE outbox SET status='failed',error=?,attempts=attempts+1 WHERE order_id=?")
            .run('Delivery failed. Check server logs and SMTP settings, then retry.', order.id);
        }
      }
    } finally { busy = false; }
  };
}
