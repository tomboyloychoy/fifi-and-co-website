import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, Check, ImagePlus, LogOut, Package, Plus, RefreshCw, ShoppingBag, X } from 'lucide-react';
import { api, ApiError, errorMessage } from './api';
import { money, type Media, type Order, type Product, type StoreConfig } from './shared';

export function Admin() {
  const [signedIn, setSignedIn] = useState(false);
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [config, setConfig] = useState<StoreConfig | null>(null);
  const [tab, setTab] = useState<'products' | 'orders'>('products');
  const [editing, setEditing] = useState<Product | 'new' | null>(null);
  const [media, setMedia] = useState<Media[]>([]);
  const [uploading, setUploading] = useState(false);
  const [cancelId, setCancelId] = useState('');
  const editor = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (editing && !editor.current?.open) editor.current?.showModal();
    if (!editing && editor.current?.open) editor.current.close();
  }, [editing]);
  async function refresh() {
    const [p, o, c] = await Promise.all([api<Product[]>('/api/products'), api<Order[]>('/api/admin/orders'), api<StoreConfig>('/api/config')]);
    setProducts(p); setOrders(o); setConfig(c);
  }
  useEffect(() => {
    api('/api/admin/session').then(async () => { setSignedIn(true); await refresh(); })
      .catch(e => { if (!(e instanceof ApiError && e.status === 401)) setError(errorMessage(e)); })
      .finally(() => setChecking(false));
  }, []);
  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError('');
    const password = String(new FormData(event.currentTarget).get('password'));
    try { await api('/api/admin/login', 'POST', { password }); setSignedIn(true); await refresh(); }
    catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  }
  async function action(work: () => Promise<unknown>, message: string) {
    setBusy(true); setError(''); setNotice('');
    try { await work(); await refresh(); setNotice(message); }
    catch (e) { setError(errorMessage(e)); if (e instanceof ApiError && e.status === 401) setSignedIn(false); }
    finally { setBusy(false); }
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const price = Math.round(Number(form.get('price')) * 100);
    const payload = { name: form.get('name'), sku: form.get('sku'), description: form.get('description'), price, stock: Number(form.get('stock')), media: media.map(m => m.id), ...(editing && editing !== 'new' ? { expectedStock: editing.stock } : {}) };
    await action(async () => {
      await api(editing && editing !== 'new' ? `/api/admin/products/${editing.id}` : '/api/admin/products', editing === 'new' ? 'POST' : 'PUT', payload);
      setEditing(null);
    }, 'Product saved.');
  }
  async function upload(file?: File) {
    if (!file) return;
    if (media.length >= 12) { setError('Each product supports at most twelve media files.'); return; }
    setUploading(true); setError('');
    try {
      const form = new FormData(); form.set('file', file);
      const result = await api<Media>('/api/admin/media', 'POST', form);
      setMedia(current => [...current, result]);
    } catch (e) { setError(errorMessage(e)); } finally { setUploading(false); }
  }
  function edit(product: Product | 'new') {
    setError(''); setEditing(product); setMedia(product === 'new' ? [] : product.media);
  }
  const errorBanner = error && <div className="alert" role="alert">{error}</div>;
  if (checking) return <div className="login-page"><p>Opening the little back office...</p></div>;
  if (!signedIn) return <main className="login-page"><a className="brand" href="/">Fifi & Co.<span>the little back office.</span></a><form className="login-card" onSubmit={login}><div className="eyebrow">JUST FOR THE SHOP OWNER</div><h1>Welcome back.</h1><p>Sign in to look after your products and orders.</p>{errorBanner}<label>Admin password<input name="password" type="password" required autoComplete="current-password" maxLength={1024} /></label><button className="button primary full" disabled={busy}>{busy ? 'Signing in...' : 'Open the shop desk'}<ArrowRight size={16} /></button></form><a href="/" className="text-button"><ArrowLeft size={14} /> Back to storefront</a></main>;
  return <div className="admin-layout">
    <aside className="sidebar"><a className="brand" href="/">Fifi & Co.<span>the little back office.</span></a><div className="eyebrow">YOUR SHOP DESK</div><button className={tab === 'products' ? 'selected' : ''} onClick={() => setTab('products')}><Package size={18} /> Products <b>{products.length}</b></button><button className={tab === 'orders' ? 'selected' : ''} onClick={() => setTab('orders')}><ShoppingBag size={18} /> Orders <b>{orders.filter(o => o.status === 'pending').length}</b></button><div className="sidebar-bottom"><a href="/"><ArrowLeft size={15} /> View storefront</a><button onClick={() => action(async () => { await api('/api/admin/logout', 'POST', {}); setSignedIn(false); }, 'Signed out.')} disabled={busy}><LogOut size={15} /> Sign out</button></div></aside>
    <main className="admin-main"><header className="admin-heading"><div><div className="eyebrow">A LITTLE CARE GOES A LONG WAY</div><h1>{tab === 'products' ? 'Your lovely collection.' : 'Good things, on their way.'}</h1><p>{tab === 'products' ? 'Add your finds, tell their story, and keep an eye on stock.' : 'Check Venmo before confirming. A customer report is not proof of payment.'}</p></div><button className="icon-button" disabled={busy} aria-label="Refresh admin data" onClick={() => action(refresh, 'Shop data refreshed.')}><RefreshCw size={18} /></button></header>
      {error && !editing && errorBanner}{notice && <div className="notice" role="status"><Check size={16} />{notice}</div>}
      {config?.mailMode === 'capture' && <div className="info"><Package size={18} /><p><strong>Development email capture is on.</strong> Notifications are saved in data\mail, not emailed. Configure SMTP for real delivery.</p></div>}
      {!config?.checkoutEnabled && <div className="alert">Checkout is disabled. Configure VENMO_HANDLE on the server.</div>}
      <div className="stat-grid"><div><span>Products</span><strong>{products.length}</strong></div><div><span>Pending orders</span><strong>{orders.filter(o => o.status === 'pending').length}</strong></div><div><span>Low-stock products</span><strong>{products.filter(p => p.stock < 5).length}</strong></div><div><span>Confirmed sales</span><strong>{money(orders.filter(o => o.status === 'confirmed').reduce((s, o) => s + o.total, 0))}</strong></div></div>
      {tab === 'products' ? <section className="admin-section"><div className="admin-section-title"><h2>All products <span className="muted">({products.length})</span></h2><button className="button primary" onClick={() => edit('new')}><Plus size={16} /> Add product</button></div><p className="fine">Stock means units currently available to sell, excluding units already reserved by pending orders.</p>
        {!products.length ? <div className="empty"><Package size={40} /><h3>Your collection starts here.</h3><p>Add your first product to bring the storefront to life.</p></div> : <div className="table-scroll"><table><thead><tr><th>Product</th><th>Product ID</th><th>Price</th><th>Available stock</th><th>Action</th></tr></thead><tbody>{products.map(p => <tr key={p.id}><td><strong>{p.name}</strong><small>{p.media.length} media files</small></td><td>{p.sku}</td><td>{money(p.price)}</td><td><span className={`pill ${p.stock < 5 ? 'pending' : 'confirmed'}`}>{p.stock} available</span></td><td><button className="text-button" onClick={() => edit(p)}>Edit <ArrowRight size={14} /></button></td></tr>)}</tbody></table></div>}
      </section> : <section className="admin-section"><div className="admin-section-title"><h2>Orders <span className="muted">({orders.length})</span></h2><span className="fine">Newest first · refresh for updates</span></div>
        {!orders.length && <div className="empty"><ShoppingBag size={40} /><h3>No orders just yet.</h3><p>Submitted guest orders will appear here.</p></div>}
        {orders.map(order => <article className="order-card" key={order.id}><div className="order-heading"><div><span className={`pill ${order.status}`}>{order.status}</span><h3>{order.customer.name}</h3><small>{new Date(order.createdAt).toLocaleString()}</small></div><strong>{money(order.total)}</strong></div><p className="fine">Venmo reference: <code>{order.reference}</code></p><div className="order-details"><div><h4>Customer & delivery</h4><a href={`mailto:${order.customer.email}`}>{order.customer.email}</a><p>{order.customer.phone}</p><p>{order.fulfillment === 'shipping' ? '$6 shipping' : 'Free in-person delivery'}</p><p className="preserve">{order.customer.address || 'No address supplied - arrange details with customer.'}</p></div><div><h4>The lovely things</h4>{order.items.map(i => <p key={i.productId}>{i.name} <small>({i.sku})</small> × {i.quantity} <strong>{money(i.price * i.quantity)}</strong></p>)}<p>Shipping <strong>{money(order.shipping)}</strong></p></div></div>
          <div className="notification"><span className={`pill ${order.notification === 'failed' ? 'cancelled' : ''}`}>Email: {order.notification}</span>{order.notification === 'captured' && <span className="fine">Local file only - not sent.</span>}{order.notificationError && <span className="fine">{order.notificationError}</span>}{['failed', 'queued'].includes(order.notification) && <button className="text-button" disabled={busy} onClick={() => action(() => api(`/api/admin/orders/${order.id}/retry-email`, 'POST', {}), 'Notification queued for retry on the next email worker run.')}><RefreshCw size={13} /> Retry email</button>}</div>
          {order.status === 'pending' && <div className="order-actions"><button className="button primary" disabled={busy} onClick={() => action(() => api(`/api/admin/orders/${order.id}/status`, 'POST', { status: 'confirmed' }), 'Payment confirmed. Stock was already reserved.')}><Check size={15} /> I verified payment - confirm</button>{cancelId === order.id ? <><span className="fine">Cancel and restore stock?</span><button className="button danger" disabled={busy} onClick={() => action(async () => { await api(`/api/admin/orders/${order.id}/status`, 'POST', { status: 'cancelled' }); setCancelId(''); }, 'Order cancelled; stock restored. No Venmo refund was issued.')}>Yes, cancel</button><button className="text-button" onClick={() => setCancelId('')}>Keep order</button></> : <button className="text-button" disabled={busy} onClick={() => setCancelId(order.id)}>Cancel order</button>}</div>}
        </article>)}
      </section>}
    </main>
    <dialog ref={editor} className="shop-dialog" onCancel={e => { if (busy || uploading) e.preventDefault(); else setEditing(null); }}>
      <button className="close" aria-label="Close product editor" disabled={busy || uploading} onClick={() => setEditing(null)}><X /></button>
      {editing && <form key={editing === 'new' ? 'new' : editing.id} onSubmit={save}><div className="eyebrow">MAKE ROOM FOR SOMETHING LOVELY</div><h2>{editing === 'new' ? 'A new little find.' : 'Edit your find.'}</h2>{errorBanner}
        <label>Product name<input name="name" required maxLength={160} defaultValue={editing === 'new' ? '' : editing.name} /></label>
        <div className="form-grid"><label>Product ID<input name="sku" required maxLength={80} defaultValue={editing === 'new' ? '' : editing.sku} /></label><label>Price (USD)<input name="price" type="number" step="0.01" min="0.01" max="1000000" required defaultValue={editing === 'new' ? '' : (editing.price / 100).toFixed(2)} /></label></div>
        <label>Description<textarea name="description" rows={3} maxLength={4000} defaultValue={editing === 'new' ? '' : editing.description} /></label>
        <label>Available quantity<input name="stock" type="number" step="1" min="0" max="1000000" required defaultValue={editing === 'new' ? 0 : editing.stock} /></label>
        <p className="fine">Set the units available for new orders, not total physical inventory. Pending orders have already reserved their units. Refresh before editing stock if another administrator may be working.</p>
        <label className="upload-zone"><ImagePlus size={23} /><strong>{uploading ? 'Uploading...' : 'Add a product image or video'}</strong><span>JPG, PNG, WebP, MP4, WebM · Up to 30 MB each · {media.length}/12</span><input type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm" disabled={uploading || media.length >= 12} onChange={e => { void upload(e.target.files?.[0]); e.target.value = ''; }} /></label>
        <div className="media-previews">{media.map(m => <div key={m.id}>{m.kind === 'image' ? <img src={m.url} alt="Product attachment" /> : <video src={m.url} controls />}<button type="button" aria-label="Remove attachment" onClick={() => setMedia(current => current.filter(i => i.id !== m.id))}><X size={13} /></button></div>)}</div>
        <button className="button primary full" disabled={busy || uploading}>{busy ? 'Saving...' : 'Save product'}<Check size={16} /></button>
      </form>}
    </dialog>
  </div>;
}
