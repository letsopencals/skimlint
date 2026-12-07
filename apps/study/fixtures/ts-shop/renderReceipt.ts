export function renderReceipt(o: Order): string {
  let s = `Order #${o.id} (${o.createdAt.toISOString().slice(0, 10)})\n`;
  for (const l of o.lines) s += `${l.qty}x ${l.name.padEnd(24)}${fmt(l.price * l.qty, o.currency).padStart(10)}${l.discount ? ` (-${fmt(l.discount, o.currency)})` : ''}\n`;
  s += `${'Subtotal'.padEnd(27)}${fmt(o.lines.reduce((a, l) => a + l.price * l.qty - (l.discount ?? 0), 0), o.currency).padStart(10)}\n`;
  if (o.shipping) s += `${'Shipping'.padEnd(27)}${fmt(o.shipping, o.currency).padStart(10)}\n`;
  s += `${'Tax'.padEnd(27)}${fmt(o.tax, o.currency).padStart(10)}\n${'Total'.padEnd(27)}${fmt(o.total, o.currency).padStart(10)}\n`;
  return s;
}
