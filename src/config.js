const rawPort = process.env.PORT ?? '3000';
export const port = Number(rawPort);

if (!/^\d+$/.test(rawPort) || port < 1 || port > 65535) {
  throw new Error('PORT must be a whole number from 1 to 65535');
}
