import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, Check, CheckCircle2, Heart, Leaf, Minus, Package, Plus, Search, ShieldCheck, ShoppingBag, Sparkles, Truck, X } from 'lucide-react';
import { api, errorMessage } from './api';
import { money, stockMessage, type Checkout, type Product, type StoreConfig } from './shared';

export function App() {
  const [products, setProducts] = useState<Product[]>([]);
  const [config, setConfig] = useState<StoreConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [cart, setCart] = useState<Record<string, number>>({});
  const [panel, setPanel] = useState<'cart' | 'checkout' | null>(null);
  const [detail, setDetail] = useState<Product | null>(null);
  const [success, setSuccess] = useState('');
  const [checkout, setCheckout] = useState<Checkout | null>(null);
  const [pending, setPending] = useState(false);
  const [checkoutError, setCheckoutError] = useState('');
  const [fulfillment, setFulfillment] = useState<'delivery' | 'shipping'>('delivery');
  const [attested, setAttested] = useState(false);
  const [notice, setNotice] = useState('');
  const dialogRef = useRef<HTMLDialogElement>(null);
  const dialogOpen = Boolean(panel || detail || success);
  useEffect(() => {
    if (dialogOpen && !dialogRef.current?.open) dialogRef.current?.showModal();
    else if (!dialogOpen && dialogRef.current?.open) dialogRef.current.close();
  }, [dialogOpen]);
  useEffect(() => {
    Promise.all([api<Product[]>('/api/products'), api<StoreConfig>('/api/config')])
      .then(([p, c]) => { setProducts(p); setConfig(c); })
      .catch(e => setError(errorMessage(e))).finally(() => setLoading(false));
  }, []);
  const count = Object.values(cart).reduce((a, b) => a + b, 0);
  const lines = products.filter(p => cart[p.id]).map(p => ({ ...p, quantity: cart[p.id] }));
  const subtotal = lines.reduce((s, p) => s + p.price * p.quantity, 0);
  const total = subtotal + (fulfillment === 'shipping' ? 600 : 0);
  const visible = products.filter(p => `${p.name} ${p.description} ${p.sku}`.toLowerCase().includes(query.toLowerCase()))
    .filter(p => filter !== 'available' || p.stock > 0);
  function add(product: Product) {
    setCart(current => ({ ...current, [product.id]: Math.min((current[product.id] || 0) + 1, product.stock) }));
    setNotice(`${product.name} added to your bag.`);
  }
  function quantity(id: string, change: number) {
    setCart(current => {
      const next = { ...current };
      next[id] = Math.max(0, Math.min((next[id] || 0) + change, products.find(p => p.id === id)!.stock));
      if (!next[id]) delete next[id];
      return next;
    });
  }
  function close() {
    if (pending) return;
    setPanel(null); setDetail(null); setSuccess('');
  }
  function prepare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setCheckout({
      reference: crypto.randomUUID(), fulfillment,
      expectedTotal: total,
      customer: { name: String(form.get('name')), email: String(form.get('email')), phone: String(form.get('phone')), address: String(form.get('address')) },
      items: lines.map(p => ({ productId: p.id, quantity: p.quantity })),
    });
    setCheckoutError(''); setAttested(false);
  }
  async function submit() {
    if (!checkout || !attested) return;
    setPending(true); setCheckoutError('');
    try {
      const result = await api<{ reference: string }>('/api/orders', 'POST', checkout);
      setSuccess(result.reference); setPanel(null); setCheckout(null); setCart({});
      setProducts(await api<Product[]>('/api/products'));
    } catch (e) { setCheckoutError(errorMessage(e)); }
    finally { setPending(false); }
  }
  return <>
    <div className="announcement"><Sparkles size={13} /> Small collection. Big little joys. <span>Thoughtfully chosen, just for you.</span></div>
    <header className="header">
      <a href="/" className="brand" aria-label="Fifi and Co home">{config?.name || 'Fifi & Co.'}<span>the little things, loved.</span></a>
      <nav aria-label="Main navigation"><a href="#collection" className="active">The collection</a><a href="#our-story">Our little story</a><a href="#how-it-works">How to order</a></nav>
      <button className="bag-button" aria-label={`Your bag ${count}`} onClick={() => { setPanel('cart'); setCheckout(null); }}><ShoppingBag size={19} /><span>Your bag</span><b>{count}</b></button>
    </header>
    <main>
      <section className="hero">
        <div className="hero-copy"><div className="eyebrow"><span className="little-line" /> A LITTLE FIND, A LOT TO LOVE</div>
          <h1>Little things.<br /><em>Lovely living.</em></h1>
          <p>Thoughtful finds to make your everyday feel a little more special. Pick something you love. We’ll take care of the rest.</p>
          <a className="button primary" href="#collection">Explore the collection <ArrowRight size={17} /></a>
          <div className="hero-foot"><Heart size={15} /> Curated with care. Shared with love.</div>
        </div>
        <div className="hero-art" aria-label="Illustration of a thoughtfully wrapped gift and a leafy stem" role="img">
          <div className="art-circle" /><div className="art-arch" /><div className="art-stem"><i /><i /><i /><i /></div>
          <div className="gift gift-back"><div className="ribbon" /></div>
          <div className="gift gift-front"><div className="ribbon" /><div className="gift-tag">for you <Heart size={13} /></div><div className="bow bow-left" /><div className="bow bow-right" /></div>
          <div className="art-note"><Sparkles size={18} /><span>A few of our<br /><em>favorite things.</em></span></div>
          <div className="art-caption">THE FIFI & CO. EDIT <span>01 / EVERYDAY JOY</span></div>
        </div>
      </section>
      <div className="benefits"><span><Leaf /> Thoughtfully selected</span><span><Heart /> A small shop with a big heart</span><span><Truck /> In-person delivery or $6 shipping</span></div>
      <section id="collection" className="collection section">
        <div className="section-heading"><div><div className="eyebrow">THE GOOD FINDS</div><h2>Meet your new favorites<span>.</span></h2><p>A little something for your space, your day, or someone you love.</p></div><span className="collection-count">{products.length.toString().padStart(2, '0')} lovely finds <ArrowDown size={15} /></span></div>
        <div className="collection-tools"><div className="filters"><button className={filter === 'all' ? 'selected' : ''} onClick={() => setFilter('all')}>All the lovely things</button><button className={filter === 'available' ? 'selected' : ''} onClick={() => setFilter('available')}>Available now</button></div><label className="search"><Search size={16} /><input placeholder="Find something lovely..." aria-label="Search products" value={query} onChange={e => setQuery(e.target.value)} /></label></div>
        {loading && <div className="empty">Gathering the good finds...</div>}
        {error && <div className="alert" role="alert">{error} <button onClick={() => window.location.reload()}>Try again</button></div>}
        {!loading && !error && !visible.length && <div className="empty"><Package size={38} /><h3>{query ? 'No finds just yet.' : 'Something lovely is on its way.'}</h3><p>{query ? 'Try another search.' : 'Our collection is being curated. Check back soon for our first little finds.'}</p>{!products.length && <a href="/admin">Shop owner? Add your first product <ArrowRight size={14} /></a>}</div>}
        <div className="product-grid">{visible.map((product, index) => <article className="product-card" key={product.id}>
          <button className={`product-image tone-${index % 4}`} onClick={() => setDetail(product)} aria-label={`View ${product.name}`}>
            {product.media.find(m => m.kind === 'image') ? <img src={product.media.find(m => m.kind === 'image')!.url} alt={product.name} loading="lazy" /> : product.media[0]?.kind === 'video' ? <video src={product.media[0].url} muted preload="metadata" /> : <div className="product-placeholder"><Package size={52} strokeWidth={0.9} /><span>Fifi & Co.</span></div>}
            {product.stock === 0 && <span className="product-badge">Until next time</span>}
            {product.stock > 0 && product.stock < 5 && <span className="product-badge">Almost gone</span>}
            {product.media.some(m => m.kind === 'video') && <span className="video-badge">Video available</span>}
          </button>
          <div className="product-meta"><span>{product.sku}</span><span>{product.media.length > 1 ? `${product.media.length} views` : 'Chosen with care'}</span></div>
          <div className="product-title"><button onClick={() => setDetail(product)}>{product.name}</button><span>{money(product.price)}</span></div>
          <p className="product-description">{product.description}</p>
          <div className={`stock ${product.stock < 5 ? 'low' : ''}`}><span />{stockMessage(product.stock)}</div>
          <button className="add-button" onClick={() => add(product)} disabled={product.stock === 0 || (cart[product.id] || 0) >= product.stock}>{product.stock === 0 ? 'Sold out' : 'Add to bag'}<Plus size={16} /></button>
        </article>)}</div>
      </section>
      <section id="how-it-works" className="how section"><div className="eyebrow">SIMPLE, PERSONAL, A LITTLE OLD-SCHOOL</div><h2>From our little shop to you.</h2><div className="steps">
        <div><span>01</span><ShoppingBag /><h3>Find your lovely thing</h3><p>Browse the collection and pop your favorites into your bag. No account needed.</p></div>
        <div><span>02</span><Heart /><h3>A little Venmo moment</h3><p>Send your total to our Venmo with your order reference, then let us know you’ve paid.</p></div>
        <div><span>03</span><Package /><h3>We’ll take it from here</h3><p>We’ll personally confirm your payment and arrange delivery or shipping with you.</p></div>
      </div></section>
      <section id="our-story" className="story"><div className="story-mark"><Heart size={36} strokeWidth={1} /><span>small shop.<br /><em>full heart.</em></span></div><div><div className="eyebrow">A NOTE FROM FIFI & CO.</div><h2>Good things come<br />from small places.</h2><p>We believe the everyday deserves a little extra love. Our collection is small on purpose: a thoughtful selection of things we’re genuinely excited to share with you.</p><span className="signature">With love, Fifi & Co.</span></div></section>
    </main>
    <footer><a className="brand" href="/">{config?.name || 'Fifi & Co.'}<span>the little things, loved.</span></a><p>A small collection of everyday joy.</p><a href="/admin">Shop administration <ArrowRight size={13} /></a><span>© {new Date().getFullYear()} Fifi & Co.</span></footer>
    <div className="sr-only" aria-live="polite">{notice}</div>
    <dialog ref={dialogRef} onCancel={e => { if (pending) e.preventDefault(); else close(); }} className="shop-dialog">
      <button className="close" onClick={close} disabled={pending} aria-label="Close dialog"><X /></button>
      {success ? <div className="success"><CheckCircle2 size={50} /><div className="eyebrow">THANK YOU, LOVELY</div><h2>Your order is in.</h2><p>We’ve received your order and will manually verify your Venmo payment. It is <strong>waiting for confirmation</strong>, not yet payment-confirmed.</p><p className="reference">{success}</p><p>Save this reference. We’ll use your contact details to arrange your {fulfillment === 'shipping' ? 'shipping' : 'in-person delivery'}.</p><button className="button primary" onClick={close}>Back to the lovely things <ArrowRight size={16} /></button></div>
      : detail ? <div className="detail"><div className="eyebrow">{detail.sku}</div><h2>{detail.name}</h2><div className="detail-media">{detail.media.map(m => m.kind === 'image' ? <img key={m.id} src={m.url} alt={detail.name} /> : <video key={m.id} src={m.url} controls preload="metadata" />)}</div><p>{detail.description}</p><h3>{money(detail.price)}</h3><p className="stock low">{stockMessage(detail.stock)}</p><button className="button primary" disabled={!detail.stock || (cart[detail.id] || 0) >= detail.stock} onClick={() => { add(detail); setDetail(null); setPanel('cart'); }}>Add to bag <Plus size={16} /></button></div>
      : panel === 'cart' ? <><div className="eyebrow">YOUR LITTLE FINDS</div><h2>Your bag <span className="muted">({count})</span></h2>
        {!lines.length ? <div className="empty"><ShoppingBag size={36} /><h3>A little room for lovely things.</h3><button className="button primary" onClick={close}>Explore the collection</button></div> : <>
          {lines.map(p => <div className="cart-line" key={p.id}><div><strong>{p.name}</strong><small>{p.sku} · {money(p.price)} each</small><div className="quantity"><button aria-label={`Remove one ${p.name}`} onClick={() => quantity(p.id, -1)}><Minus size={13} /></button><span>{p.quantity}</span><button aria-label={`Add one ${p.name}`} disabled={p.quantity >= p.stock} onClick={() => quantity(p.id, 1)}><Plus size={13} /></button></div></div><strong>{money(p.price * p.quantity)}</strong></div>)}
          <div className="totals"><span>Subtotal</span><strong>{money(subtotal)}</strong></div><p className="fine">Choose free in-person delivery or $6 shipping at checkout.</p>
          {config && !config.checkoutEnabled && <div className="alert">Checkout is unavailable until the shop configures its Venmo handle.</div>}
          <button className="button primary full" disabled={!config?.checkoutEnabled} onClick={() => { setPanel('checkout'); setCheckoutError(''); }}>Checkout with Venmo <ArrowRight size={16} /></button><p className="secure"><ShieldCheck size={14} /> No account. No card details. Just Venmo.</p>
        </>}
      </> : panel === 'checkout' && <>
        <div className="eyebrow">ONE STEP CLOSER</div><h2>{checkout ? 'Your Venmo moment.' : 'Make it yours.'}</h2>
        {!checkout ? <form onSubmit={prepare}>
          <p className="fine">We’ll use these details to confirm your order and arrange delivery.</p>
          <label>Full name<input name="name" autoComplete="name" required maxLength={160} /></label>
          <label>Email<input name="email" type="email" autoComplete="email" required maxLength={254} /></label>
          <label>Phone<input name="phone" type="tel" autoComplete="tel" required maxLength={50} /></label>
          <fieldset><legend>How would you like your order?</legend><label className="radio"><input type="radio" name="fulfillment" checked={fulfillment === 'delivery'} onChange={() => setFulfillment('delivery')} /><span>In-person delivery</span><strong>Free</strong></label><label className="radio"><input type="radio" name="fulfillment" checked={fulfillment === 'shipping'} onChange={() => setFulfillment('shipping')} /><span>Shipping</span><strong>$6.00</strong></label></fieldset>
          <label>Address <span className="muted">(optional)</span><textarea name="address" autoComplete="street-address" rows={2} maxLength={1000} /></label><p className="fine">No address yet? We’ll follow up to arrange the details, including shipping.</p>
          <div className="totals"><span>Subtotal</span><strong>{money(subtotal)}</strong><span>{fulfillment === 'shipping' ? 'Shipping' : 'In-person delivery'}</span><strong>{fulfillment === 'shipping' ? '$6.00' : 'Free'}</strong><b>Total</b><b>{money(total)}</b></div>
          <button className="button primary full" type="submit">Continue to payment instructions <ArrowRight size={16} /></button><button className="text-button" type="button" onClick={() => setPanel('cart')}><ArrowLeft size={14} /> Back to bag</button>
        </form> : <div>
          <p>Send exactly <strong>{money(checkout.expectedTotal)}</strong> to:</p>
          <div className="venmo"><span className="venmo-logo">V</span><strong>@{config?.venmo}</strong><a href={`https://venmo.com/${config?.venmo}`} target="_blank" rel="noreferrer">Open Venmo <ArrowRight size={15} /></a></div>
          <p className="fine">Include this exact reference in the Venmo payment note:</p><div className="reference">{checkout.reference}</div>
          <div className="info"><ShieldCheck size={18} /><p>Payment happens in Venmo, not on this website. Your order is submitted and stock reserved only after you click below. Our shop will verify payment manually.</p></div>
          <label className="radio attest"><input type="checkbox" checked={attested} onChange={e => setAttested(e.target.checked)} disabled={pending} /><span>I sent {money(checkout.expectedTotal)} with the reference above.</span></label>
          {checkoutError && <div className="alert" role="alert">{checkoutError}</div>}
          <button className="button primary full" onClick={submit} disabled={!attested || pending}>{pending ? 'Submitting your order...' : 'I sent payment - place my order'}<Check size={16} /></button>
          <button className="text-button" disabled={pending} onClick={() => { setCheckout(null); setCheckoutError(''); }}>Edit details (use only before paying)</button>
          <p className="fine">Already paid but submission failed? Retry with this same reference. If stock or pricing changed, contact the shop before sending any more money.</p>
        </div>}
      </>}
    </dialog>
  </>;
}
