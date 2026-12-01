import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { prismaMock, resetPrismaMock } from '../helpers/prismaMock.js';

vi.mock('../../src/config/prisma.js', () => ({ prisma: prismaMock }));

const config = vi.hoisted(() => ({ stripe: null }));
vi.mock('../../src/config/env.js', async (importOriginal) => {
  const real = await importOriginal();
  return {
    env: new Proxy({ ...real.env }, { get: (o, clave) => (clave === 'stripe' ? config.stripe : o[clave]) }),
  };
});

const stripeMock = vi.hoisted(() => ({
  paymentIntents: { list: vi.fn() },
  refunds: { create: vi.fn() },
}));
// Se usa con new: en Vitest 4 el simulacro debe ser una funcion normal, no una flecha
vi.mock('stripe', () => ({ default: vi.fn(function () { return stripeMock; }) }));

const { reconciliarPagosHuerfanos, iniciarConciliacion } = await import(
  '../../src/services/reconcile.service.js'
);

const STRIPE = { secretKey: 'sk_test_clave_de_prueba', publishableKey: 'pk_test_clave_publica' };
const AHORA = Date.UTC(2026, 10, 13, 12, 0, 0);

const pago = (id, extra = {}) => ({
  id,
  status: 'succeeded',
  metadata: { userId: '1', origen: 'shopdev' },
  latest_charge: { refunded: false, amount_refunded: 0 },
  ...extra,
});

// stripe.paymentIntents.list devuelve algo que se recorre con for await
const listaDe = (pagos) => ({
  async *[Symbol.asyncIterator]() {
    for (const p of pagos) yield p;
  },
});

beforeEach(() => {
  resetPrismaMock();
  stripeMock.paymentIntents.list.mockReset();
  stripeMock.refunds.create.mockReset();
  stripeMock.refunds.create.mockResolvedValue({ id: 're_1' });
  prismaMock.order.findUnique.mockResolvedValue(null);
  config.stripe = STRIPE;
});

const reconciliar = () => reconciliarPagosHuerfanos({ ahora: AHORA });

describe('reconciliarPagosHuerfanos', () => {
  it('reembolsa un pago cobrado que no tiene pedido', async () => {
    stripeMock.paymentIntents.list.mockReturnValue(listaDe([pago('pi_huerfano1')]));

    const resumen = await reconciliar();

    expect(resumen).toEqual({ revisados: 1, reembolsados: 1, errores: 0 });
    expect(prismaMock.order.findUnique).toHaveBeenCalledWith({ where: { paymentRef: 'pi_huerfano1' } });
    expect(stripeMock.refunds.create).toHaveBeenCalledWith(
      { payment_intent: 'pi_huerfano1' },
      { idempotencyKey: 'sin-pedido-pi_huerfano1' }
    );
  });

  it('no toca un pago que ya tiene pedido', async () => {
    stripeMock.paymentIntents.list.mockReturnValue(listaDe([pago('pi_conpedido')]));
    prismaMock.order.findUnique.mockResolvedValue({ id: 5, paymentRef: 'pi_conpedido' });

    const resumen = await reconciliar();

    expect(resumen.reembolsados).toBe(0);
    expect(stripeMock.refunds.create).not.toHaveBeenCalled();
  });

  it.each([
    ['no cobrado', { status: 'requires_payment_method' }],
    ['cancelado', { status: 'canceled' }],
    ['ajeno a esta tienda (sin marca de origen)', { metadata: {} }],
    ['de otra aplicacion que usa el mismo campo userId', { metadata: { userId: '1' } }],
    ['de otra aplicacion con otro origen', { metadata: { userId: '1', origen: 'otra-app' } }],
    ['sin metadatos', { metadata: undefined }],
    ['ya reembolsado', { latest_charge: { refunded: true, amount_refunded: 500 } }],
    ['reembolsado en parte', { latest_charge: { refunded: false, amount_refunded: 100 } }],
  ])('ignora un pago %s', async (_nombre, extra) => {
    stripeMock.paymentIntents.list.mockReturnValue(listaDe([pago('pi_ignorado', extra)]));

    const resumen = await reconciliar();

    expect(resumen.reembolsados).toBe(0);
    expect(stripeMock.refunds.create).not.toHaveBeenCalled();
  });

  it('solo mira pagos de mas de 30 minutos, para no reembolsar compras en curso', async () => {
    stripeMock.paymentIntents.list.mockReturnValue(listaDe([]));

    await reconciliar();

    const { created, expand } = stripeMock.paymentIntents.list.mock.calls[0][0];
    expect(created.lte).toBe(Math.floor((AHORA - 30 * 60 * 1000) / 1000));
    expect(created.gte).toBe(Math.floor((AHORA - 3 * 24 * 60 * 60 * 1000) / 1000));
    expect(expand).toEqual(['data.latest_charge']);
  });

  it('revisa varios pagos y reembolsa solo los huerfanos', async () => {
    stripeMock.paymentIntents.list.mockReturnValue(
      listaDe([pago('pi_a'), pago('pi_b'), pago('pi_c')])
    );
    prismaMock.order.findUnique.mockImplementation(async ({ where }) =>
      where.paymentRef === 'pi_b' ? { id: 1 } : null
    );

    const resumen = await reconciliar();

    expect(resumen).toEqual({ revisados: 3, reembolsados: 2, errores: 0 });
    expect(stripeMock.refunds.create.mock.calls.map(([arg]) => arg.payment_intent)).toEqual(['pi_a', 'pi_c']);
  });

  it('si un reembolso falla sigue con los demas y cuenta el error', async () => {
    stripeMock.paymentIntents.list.mockReturnValue(listaDe([pago('pi_falla'), pago('pi_ok')]));
    stripeMock.refunds.create.mockRejectedValueOnce(new Error('Stripe caido'));

    const resumen = await reconciliar();

    expect(resumen).toEqual({ revisados: 2, reembolsados: 1, errores: 1 });
  });

  it('si no se puede listar en Stripe devuelve el error contado y no lanza', async () => {
    stripeMock.paymentIntents.list.mockImplementation(() => {
      throw new Error('ETIMEDOUT');
    });

    await expect(reconciliar()).resolves.toMatchObject({ errores: 1, reembolsados: 0 });
  });

  it('no hace nada si Stripe no esta configurado', async () => {
    config.stripe = null;

    const resumen = await reconciliar();

    expect(resumen).toEqual({ revisados: 0, reembolsados: 0, errores: 0 });
    expect(stripeMock.paymentIntents.list).not.toHaveBeenCalled();
  });
});

describe('iniciarConciliacion', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    stripeMock.paymentIntents.list.mockImplementation(() => listaDe([]));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('devuelve null y no programa nada si Stripe no esta configurado', async () => {
    config.stripe = null;

    expect(iniciarConciliacion()).toBeNull();
    await vi.advanceTimersByTimeAsync(60 * 60 * 1000);

    expect(stripeMock.paymentIntents.list).not.toHaveBeenCalled();
  });

  it('hace una primera pasada al minuto y luego una cada 15 minutos', async () => {
    const detener = iniciarConciliacion();

    await vi.advanceTimersByTimeAsync(59_000);
    expect(stripeMock.paymentIntents.list).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1_000);
    expect(stripeMock.paymentIntents.list).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(15 * 60 * 1000);
    expect(stripeMock.paymentIntents.list).toHaveBeenCalledTimes(2);

    detener();
  });

  it('la funcion devuelta detiene el programa', async () => {
    const detener = iniciarConciliacion();
    detener();

    await vi.advanceTimersByTimeAsync(60 * 60 * 1000);

    expect(stripeMock.paymentIntents.list).not.toHaveBeenCalled();
  });

  it('no solapa pasadas: si una sigue en curso, la siguiente se salta', async () => {
    let terminar;
    // Un iterador que no termina hasta que el test lo libera
    stripeMock.paymentIntents.list.mockImplementation(() => ({
      [Symbol.asyncIterator]: () => ({
        next: () => new Promise((resolve) => (terminar = () => resolve({ done: true }))),
      }),
    }));
    const detener = iniciarConciliacion();

    await vi.advanceTimersByTimeAsync(60_000); // empieza la primera y se queda esperando
    await vi.advanceTimersByTimeAsync(15 * 60 * 1000); // llega el intervalo con la primera en curso
    expect(stripeMock.paymentIntents.list).toHaveBeenCalledTimes(1);

    terminar();
    await vi.advanceTimersByTimeAsync(15 * 60 * 1000);
    expect(stripeMock.paymentIntents.list).toHaveBeenCalledTimes(2);

    detener();
  });
});
