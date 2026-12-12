export interface Media { id: string; url: string; kind: 'image' | 'video' }
export interface Product {
  id: string; sku: string; name: string; description: string;
  price: number; stock: number; media: Media[];
}
export interface Customer {
  name: string; email: string; phone: string; address: string;
}
export interface Checkout {
  reference: string; customer: Customer; fulfillment: 'delivery' | 'shipping';
  expectedTotal: number;
  items: { productId: string; quantity: number }[];
}
export interface Order {
  id: string; reference: string; customer: Customer; fulfillment: 'delivery' | 'shipping';
  items: { productId: string; sku: string; name: string; price: number; quantity: number }[];
  subtotal: number; shipping: number; total: number;
  status: 'pending' | 'confirmed' | 'cancelled'; createdAt: string;
  notification: 'queued' | 'sent' | 'captured' | 'failed';
  notificationError: string | null;
}
export interface StoreConfig {
  name: string; venmo: string; checkoutEnabled: boolean; mailMode: 'smtp' | 'capture';
}
export const money = (cents: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cents / 100);
export const stockMessage = (stock: number) => stock === 0 ? 'Sold out' : stock < 5 ? `Order soon, only ${stock} items left` : 'In stock';
