import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './storefront';
import { Admin } from './admin';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>{window.location.pathname.startsWith('/admin') ? <Admin /> : <App />}</React.StrictMode>,
);
