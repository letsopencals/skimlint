export async function reserveStock(order: Order, store: StockStore): Promise<Reservation> {
  const reserved: ReservedLine[] = [];

  try {
    for (const line of order.lines) {
      const available = await store.available(line.sku);
      if (available < line.quantity) {
        throw new OutOfStockError(line.sku, available, line.quantity);
      }
      await store.hold(line.sku, line.quantity, order.id);
      reserved.push({ sku: line.sku, quantity: line.quantity });
    }
  } catch (error) {
    await Promise.all(reserved.map((line) => store.release(line.sku, line.quantity, order.id)));
    throw error;
  }

  return { orderId: order.id, lines: reserved, until: addMinutes(new Date(), 15) };
}
