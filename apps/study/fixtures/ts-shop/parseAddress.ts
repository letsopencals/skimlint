export function parseAddress(raw: Record<string, unknown>): Address {
  const street = String(raw.street ?? '').trim();
  const city = String(raw.city ?? '').trim();
  const postcode = String(raw.postcode ?? '').replace(/\s+/g, '').toUpperCase();
  const country = String(raw.country ?? 'GB').toUpperCase();

  if (!street || !city) {
    throw new ValidationError('street and city are required');
  }
  if (!POSTCODE[country]?.test(postcode)) {
    throw new ValidationError(`postcode ${postcode} is not valid for ${country}`);
  }

  return { street, city, postcode, country };
}
