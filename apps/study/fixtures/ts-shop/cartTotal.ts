export function cartTotal(cart: Cart, rules: PriceRules): Money {
  const subtotal = cart.lines.reduce((sum, line) => sum + line.price * line.quantity, 0);

  const discount = rules.discounts
    .filter((rule) => rule.appliesTo(cart))
    .reduce((best, rule) => Math.max(best, rule.amount(subtotal)), 0);

  const taxable = Math.max(0, subtotal - discount);
  const tax = Math.round(taxable * rules.taxRate);

  return { amount: taxable + tax, currency: cart.currency };
}
