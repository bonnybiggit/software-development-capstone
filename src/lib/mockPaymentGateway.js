export async function charge({ decline, confirm }) {
  if (decline) return { approved: false };
  const booking = await confirm();
  return { approved: true, booking };
}
