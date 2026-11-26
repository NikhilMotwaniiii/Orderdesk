import { AppError } from './errors';
export function lineTotal(price: number, quantity: number) {
  const result = price * quantity;
  if (!Number.isSafeInteger(result) || result < 0 || result > 2_000_000_000)
    throw new AppError(400, 'AMOUNT_TOO_LARGE', 'Order amount exceeds the supported limit.');
  return result;
}
export function totalAmount(lines: number[]) {
  return lineTotal(
    lines.reduce((a, b) => a + b, 0),
    1,
  );
}
