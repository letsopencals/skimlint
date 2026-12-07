export function shippingQuote(cart: Cart, to: Address): Quote {
  const weight = cart.lines.reduce((sum, line) => sum + line.weightGrams * line.quantity, 0);
  const zone = zoneFor(to.country);
  const base = zone.rates.find((rate) => weight <= rate.upToGrams) ?? zone.rates[zone.rates.length - 1];
  const free = cartTotal(cart, defaultRules).amount >= zone.freeAbove;
  return { carrier: base.carrier, amount: free ? 0 : base.amount, days: base.days };
}
