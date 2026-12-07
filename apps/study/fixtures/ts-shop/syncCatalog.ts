export async function syncCatalog(api: CatalogApi, db: Db, log: Logger) {
  let page = 1, created = 0, updated = 0, skipped = 0;
  while (true) {
    const res = await api.products({ page, perPage: 100 });
    if (!res.items.length) break;
    for (const p of res.items) {
      const existing = await db.products.findBySku(p.sku);
      if (!existing) { await db.products.insert({ sku: p.sku, name: p.title, price: Math.round(p.price * 100), stock: p.inventory ?? 0 }); created++; continue; }
      if (existing.name !== p.title || existing.price !== Math.round(p.price * 100) || existing.stock !== (p.inventory ?? 0)) {
        await db.products.update(existing.id, { name: p.title, price: Math.round(p.price * 100), stock: p.inventory ?? 0 }); updated++;
      } else skipped++;
    }
    page++;
  }
  log.info(`catalog sync: ${created} created, ${updated} updated, ${skipped} unchanged`);
}
