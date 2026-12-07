export function applyCoupon(cart: Cart, code: string, now: Date): Cart {
  if (!code) return cart;
  const coupon = coupons.find((c) => c.code === code.trim().toUpperCase());
  if (coupon) {
    if (coupon.expiresAt && coupon.expiresAt < now) {
      throw new CouponError('expired', code);
    } else {
      if (coupon.minTotal && cartTotal(cart, defaultRules).amount < coupon.minTotal) {
        throw new CouponError('below-minimum', code);
      } else {
        if (cart.coupons.some((c) => c.code === coupon.code)) {
          return cart;
        } else {
          if (!coupon.stackable && cart.coupons.length > 0) {
            throw new CouponError('not-stackable', code);
          } else {
            return { ...cart, coupons: [...cart.coupons, coupon] };
          }
        }
      }
    }
  } else {
    throw new CouponError('unknown', code);
  }
}
