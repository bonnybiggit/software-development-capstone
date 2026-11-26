export async function charge({ decline, confirm }) {
  if (decline) return { approved: false };
  const booking = await confirm();
  return { approved: true, booking };
}

// A synchronous simulation. The booking row records the refund in the surrounding transaction.
export function refund({ reference, amountCents }) {
  return { reference, amountCents };
}
