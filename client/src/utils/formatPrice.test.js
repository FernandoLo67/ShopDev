import { describe, it, expect } from 'vitest';
import { formatPrice } from './formatPrice';

describe('formatPrice', () => {
  it('formatea un numero como quetzales', () => {
    expect(formatPrice(1234.5)).toBe('Q1,234.50');
  });

  it('acepta el string que devuelve Prisma para los campos Decimal', () => {
    expect(formatPrice('699.00')).toBe('Q699.00');
  });

  it('siempre muestra dos decimales', () => {
    expect(formatPrice(10)).toBe('Q10.00');
    expect(formatPrice(0)).toBe('Q0.00');
  });

  it('redondea a dos decimales', () => {
    expect(formatPrice(1.005)).toBe('Q1.01');
  });

  it('agrupa los miles con coma', () => {
    expect(formatPrice(1000000)).toBe('Q1,000,000.00');
  });

  it('no usa el simbolo del dolar', () => {
    expect(formatPrice(50)).not.toContain('$');
  });
});
