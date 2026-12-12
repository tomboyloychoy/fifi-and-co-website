import express from 'express';
import path from 'node:path';
import { loadConfig } from './config.js';
import { createApp } from './app.js';

const config = loadConfig();
const { app, store, flushMail, errorHandler } = createApp(config);
if (config.NODE_ENV === 'development') {
  const { createServer } = await import('vite');
  const vite = await createServer({ server: { middlewareMode: true }, appType: 'spa' });
  app.use(vite.middlewares);
} else {
  const dist = path.resolve('dist');
  app.use(express.static(dist));
  app.get('/{*path}', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}
app.use(errorHandler);
const server = app.listen(config.PORT, config.HOST, () => {
  console.log(`${config.STORE_NAME}: http://${config.HOST}:${config.PORT}`);
  console.log(`Email mode: ${config.MAIL_MODE}${config.MAIL_MODE === 'capture' ? ' (NOT real delivery; inspect data/mail)' : ''}`);
  if (!config.ADMIN_PASSWORD) console.warn('Admin disabled: configure ADMIN_PASSWORD.');
  if (!config.VENMO_HANDLE) console.warn('Checkout disabled: configure VENMO_HANDLE.');
});
const timer = setInterval(() => { void flushMail().catch(error => console.error('Email worker failed:', error)); }, 15000);
void flushMail().catch(error => console.error('Email worker failed:', error));
function shutdown() {
  clearInterval(timer);
  server.close(() => { store.db.close(); process.exit(0); });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
