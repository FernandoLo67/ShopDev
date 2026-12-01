import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { prismaMock, resetPrismaMock } from '../helpers/prismaMock.js';

vi.mock('../../src/config/prisma.js', () => ({ prisma: prismaMock }));

// Configuracion de Stripe inyectable: env.js lee process.env una sola vez
const config = vi.hoisted(() => ({ stripe: null }));
vi.mock('../../src/config/env.js', async (importOriginal) => {
  const real = await importOriginal();
  return {
    env: new Proxy({ ...real.env }, {
      get: (objetivo, clave) => (clave === 'stripe' ? config.stripe : objetivo[clave]),
    }),
  };
});

// SDK de Stripe simulado: ningun test habla con la red
const stripeMock = vi.hoisted(() => ({
  paymentIntents: { create: vi.fn(), retrieve: vi.fn() },
  refunds: { create: vi.fn() },
}));
// Se usa con new: en Vitest 4 el simulacro debe ser una funcion normal, no una flecha
vi.mock('stripe', () => ({ default: vi.fn(function () { return stripeMock; }) }));

const { default: app } = await import('../../src/app.js');
const { env } = await import('../../src/config/env.js');

const CLIENTE = { id: 1, nombre: 'Ana', email: 'ana@test.com', rol: 'CLIENTE' };
const STRIPE = { secretKey: 'sk_test_clave_de_prueba', publishableKey: 'pk_test_clave_publica' };
const PI = 'pi_3TestIntent12345';

const token = jwt.sign({ id: CLIENTE.id, email: CLIENTE.email, rol: CLIENTE.rol }, env.jwtSecret, {
  algorithm: 'HS256',
  expiresIn: '1h',
});
const auth = (req) => req.set('Authorization', `Bearer ${token}`);

// 2 x Q149.00 + 1 x Q269.00 = Q567.00 = 56700 centavos
const LINEAS = [
  { productId: 3, cantidad: 2, product: { id: 3, nombre: 'Camiseta', precio: '149.00', stock: 10 } },
  { productId: 5, cantidad: 1, product: { id: 5, nombre: 'Lampara', precio: '269.00', stock: 4 } },
];
const CENTAVOS = 56700;

const intentPagado = (extra = {}) => ({
  id: PI,
  status: 'succeeded',
  amount: CENTAVOS,
  currency: 'gtq',
  metadata: { userId: '1' },
  ...extra,
});

const pedidoCreado = { id: 70, userId: 1, estado: 'PAGADO', paymentRef: PI, items: [] };

const crearPedido = (cuerpo = { paymentIntentId: PI }) => auth(request(app).post('/api/orders')).send(cuerpo);

beforeEach(() => {
  resetPrismaMock();
  Object.values(stripeMock.paymentIntents).forEach((fn) => fn.mockReset());
  stripeMock.refunds.create.mockReset();
  config.stripe = STRIPE;

  prismaMock.user.findUnique.mockResolvedValue(CLIENTE);
  prismaMock.cartItem.findMany.mockResolvedValue(LINEAS);
  prismaMock.order.findUnique.mockResolvedValue(null);
  prismaMock.order.create.mockResolvedValue(pedidoCreado);
  prismaMock.product.updateMany.mockResolvedValue({ count: 1 });
  stripeMock.paymentIntents.retrieve.mockResolvedValue(intentPagado());
  stripeMock.refunds.create.mockResolvedValue({ id: 're_1' });
});

describe('GET /api/payments/config', () => {
  it('con Stripe configurado devuelve la clave publica y nunca la secreta', async () => {
    const res = await request(app).get('/api/payments/config');

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ provider: 'stripe', publishableKey: STRIPE.publishableKey, currency: 'gtq' });
    expect(JSON.stringify(res.body)).not.toContain(STRIPE.secretKey);
  });

  it('sin Stripe indica el pago simulado', async () => {
    config.stripe = null;

    const res = await request(app).get('/api/payments/config');

    expect(res.body.data).toEqual({ provider: 'simulated', publishableKey: null, currency: 'gtq' });
  });
});

describe('POST /api/payments/intent', () => {
  beforeEach(() => {
    stripeMock.paymentIntents.create.mockResolvedValue({ id: PI, client_secret: `${PI}_secret_abc` });
  });

  it('calcula el importe en el servidor, en centavos de quetzal', async () => {
    const res = await auth(request(app).post('/api/payments/intent')).send({ amount: 1 });

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ clientSecret: `${PI}_secret_abc`, paymentIntentId: PI, amount: CENTAVOS });
    expect(stripeMock.paymentIntents.create).toHaveBeenCalledWith({
      amount: CENTAVOS,
      currency: 'gtq',
      automatic_payment_methods: { enabled: true },
      metadata: { userId: '1', origen: 'shopdev' },
    });
  });

  it('ignora cualquier importe que mande el cliente', async () => {
    await auth(request(app).post('/api/payments/intent')).send({ amount: 1, currency: 'usd' });

    expect(stripeMock.paymentIntents.create.mock.calls[0][0].amount).toBe(CENTAVOS);
    expect(stripeMock.paymentIntents.create.mock.calls[0][0].currency).toBe('gtq');
  });

  it('responde 400 con el carrito vacio y no llama a Stripe', async () => {
    prismaMock.cartItem.findMany.mockResolvedValue([]);

    const res = await auth(request(app).post('/api/payments/intent'));

    expect(res.status).toBe(400);
    expect(stripeMock.paymentIntents.create).not.toHaveBeenCalled();
  });

  it('responde 409 si no hay stock suficiente y no cobra', async () => {
    prismaMock.cartItem.findMany.mockResolvedValue([{ ...LINEAS[0], cantidad: 99 }]);

    const res = await auth(request(app).post('/api/payments/intent'));

    expect(res.status).toBe(409);
    expect(stripeMock.paymentIntents.create).not.toHaveBeenCalled();
  });

  it('responde 502 sin filtrar el detalle de Stripe', async () => {
    stripeMock.paymentIntents.create.mockRejectedValue(
      Object.assign(new Error('Invalid API Key provided: sk_test_clave_de_prueba'), { type: 'StripeAuthenticationError' })
    );

    const res = await auth(request(app).post('/api/payments/intent'));

    expect(res.status).toBe(502);
    expect(JSON.stringify(res.body)).not.toContain('sk_test');
  });

  it('exige autenticacion', async () => {
    expect((await request(app).post('/api/payments/intent')).status).toBe(401);
  });

  it('responde 400 si Stripe no esta configurado', async () => {
    config.stripe = null;

    const res = await auth(request(app).post('/api/payments/intent'));

    expect(res.status).toBe(400);
  });
});

describe('POST /api/orders con Stripe', () => {
  it('crea el pedido guardando la referencia del pago', async () => {
    const res = await crearPedido();

    expect(res.status).toBe(201);
    expect(stripeMock.paymentIntents.retrieve).toHaveBeenCalledWith(PI, { expand: ['latest_charge'] });
    expect(prismaMock.order.create.mock.calls[0][0].data.paymentRef).toBe(PI);
    expect(stripeMock.refunds.create).not.toHaveBeenCalled();
    expect(prismaMock.cartItem.deleteMany).toHaveBeenCalled();
  });

  describe('validacion de la peticion', () => {
    it('exige paymentIntentId', async () => {
      const res = await crearPedido({});

      expect(res.status).toBe(400);
    });

    it('no acepta datos de tarjeta en lugar del pago: nunca llegan a este servidor', async () => {
      const res = await crearPedido({
        payment: { numeroTarjeta: '4242424242424242', expiracion: '12/40', cvv: '123', titular: 'Ana' },
      });

      expect(res.status).toBe(400);
      expect(stripeMock.paymentIntents.retrieve).not.toHaveBeenCalled();
    });

    it.each(['no-es-un-pi', 'pi_', 'pi_corto', '../etc/passwd'])('rechaza el identificador %s', async (id) => {
      const res = await crearPedido({ paymentIntentId: id });

      expect(res.status).toBe(400);
      expect(stripeMock.paymentIntents.retrieve).not.toHaveBeenCalled();
    });
  });

  describe('verificacion del pago contra Stripe', () => {
    it('responde 402 si el pago no se completo y no crea pedido ni reembolsa', async () => {
      stripeMock.paymentIntents.retrieve.mockResolvedValue(intentPagado({ status: 'requires_payment_method' }));

      const res = await crearPedido();

      expect(res.status).toBe(402);
      expect(prismaMock.order.create).not.toHaveBeenCalled();
      expect(stripeMock.refunds.create).not.toHaveBeenCalled();
    });

    it('responde 403 si el pago es de otro usuario', async () => {
      stripeMock.paymentIntents.retrieve.mockResolvedValue(intentPagado({ metadata: { userId: '77' } }));

      const res = await crearPedido();

      expect(res.status).toBe(403);
      expect(prismaMock.order.create).not.toHaveBeenCalled();
      expect(stripeMock.refunds.create).not.toHaveBeenCalled();
    });

    it('rechaza un pago en otra moneda', async () => {
      stripeMock.paymentIntents.retrieve.mockResolvedValue(intentPagado({ currency: 'usd' }));

      expect((await crearPedido()).status).toBe(400);
      expect(prismaMock.order.create).not.toHaveBeenCalled();
    });

    // Un pago reembolsado sigue con status "succeeded": sin esta comprobacion, reintentar
    // tras el reembolso automatico entregaria el pedido gratis.
    it.each([
      ['reembolsado por completo', { refunded: true, amount_refunded: CENTAVOS }],
      ['reembolsado en parte', { refunded: false, amount_refunded: 100 }],
    ])('rechaza un pago %s y no crea el pedido', async (_nombre, cargo) => {
      stripeMock.paymentIntents.retrieve.mockResolvedValue(intentPagado({ latest_charge: cargo }));

      const res = await crearPedido();

      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/reembolsado/i);
      expect(prismaMock.order.create).not.toHaveBeenCalled();
      expect(stripeMock.refunds.create).not.toHaveBeenCalled();
    });

    it('acepta un pago cuyo cargo no tiene devoluciones', async () => {
      stripeMock.paymentIntents.retrieve.mockResolvedValue(
        intentPagado({ latest_charge: { refunded: false, amount_refunded: 0 } })
      );

      expect((await crearPedido()).status).toBe(201);
    });

    it('responde 400 si el pago no existe en Stripe', async () => {
      stripeMock.paymentIntents.retrieve.mockRejectedValue(
        Object.assign(new Error('No such payment_intent'), { code: 'resource_missing', statusCode: 404 })
      );

      expect((await crearPedido()).status).toBe(400);
    });

    it('responde 502 si Stripe no responde', async () => {
      stripeMock.paymentIntents.retrieve.mockRejectedValue(new Error('ETIMEDOUT'));

      expect((await crearPedido()).status).toBe(502);
      expect(prismaMock.order.create).not.toHaveBeenCalled();
    });
  });

  describe('si el pedido no se puede crear despues de cobrar, se reembolsa', () => {
    it('reembolsa cuando el carrito cambio despues de iniciar el pago', async () => {
      prismaMock.cartItem.findMany.mockResolvedValue([{ ...LINEAS[0], cantidad: 3 }, LINEAS[1]]);

      const res = await crearPedido();

      expect(res.status).toBe(409);
      expect(res.body.message).toMatch(/reembolsado/i);
      expect(stripeMock.refunds.create).toHaveBeenCalledWith(
        { payment_intent: PI },
        { idempotencyKey: `sin-pedido-${PI}` }
      );
      expect(prismaMock.order.create).not.toHaveBeenCalled();
    });

    it('reembolsa cuando otro cliente se lleva la ultima unidad', async () => {
      prismaMock.product.updateMany.mockResolvedValue({ count: 0 });

      const res = await crearPedido();

      expect(res.status).toBe(409);
      expect(res.body.message).toMatch(/ultimas unidades/i);
      expect(res.body.message).toMatch(/reembolsado/i);
      expect(stripeMock.refunds.create).toHaveBeenCalledTimes(1);
      expect(prismaMock.cartItem.deleteMany).not.toHaveBeenCalled();
    });

    it('reembolsa cuando el carrito quedo vacio', async () => {
      prismaMock.cartItem.findMany.mockResolvedValue([]);

      const res = await crearPedido();

      expect(res.status).toBe(400);
      expect(stripeMock.refunds.create).toHaveBeenCalledTimes(1);
    });

    it('si el reembolso falla, avisa con la referencia y lo deja registrado', async () => {
      prismaMock.product.updateMany.mockResolvedValue({ count: 0 });
      stripeMock.refunds.create.mockRejectedValue(new Error('Stripe caido'));

      const res = await crearPedido();

      expect(res.status).toBe(409);
      expect(res.body.message).toContain(PI);
      expect(res.body.message).toMatch(/soporte/i);
    });

    it('un error inesperado tambien reembolsa y sigue siendo 500', async () => {
      prismaMock.order.create.mockRejectedValue(new Error('base de datos caida'));

      const res = await crearPedido();

      expect(res.status).toBe(500);
      expect(stripeMock.refunds.create).toHaveBeenCalledTimes(1);
    });
  });

  describe('idempotencia', () => {
    it('reintentar con un pago ya usado devuelve el pedido existente, sin verificar ni crear otro', async () => {
      prismaMock.order.findUnique.mockResolvedValue(pedidoCreado);

      const res = await crearPedido();

      expect(res.status).toBe(201);
      expect(res.body.data.id).toBe(70);
      expect(stripeMock.paymentIntents.retrieve).not.toHaveBeenCalled();
      expect(prismaMock.order.create).not.toHaveBeenCalled();
      expect(stripeMock.refunds.create).not.toHaveBeenCalled();
    });

    it('un pago que ya origino el pedido de otro usuario responde 409', async () => {
      prismaMock.order.findUnique.mockResolvedValue({ ...pedidoCreado, userId: 77 });

      const res = await crearPedido();

      expect(res.status).toBe(409);
      expect(prismaMock.order.create).not.toHaveBeenCalled();
    });

    it('dos peticiones simultaneas con el mismo pago: la segunda devuelve el pedido y NO reembolsa', async () => {
      prismaMock.order.findUnique
        .mockResolvedValueOnce(null) // busqueda inicial por paymentRef
        .mockResolvedValueOnce(pedidoCreado); // tras la violacion de unicidad
      prismaMock.order.create.mockRejectedValue(Object.assign(new Error('Unique constraint'), { code: 'P2002' }));

      const res = await crearPedido();

      expect(res.status).toBe(201);
      expect(res.body.data.id).toBe(70);
      expect(stripeMock.refunds.create).not.toHaveBeenCalled();
    });
  });
});

describe('POST /api/orders/:id/cancel con pago de Stripe', () => {
  const pedido = (extra = {}) => ({
    id: 40,
    userId: 1,
    estado: 'PAGADO',
    total: '567.00',
    paymentRef: PI,
    items: [{ productId: 3, cantidad: 2 }],
    ...extra,
  });

  const cancelar = () => auth(request(app).post('/api/orders/40/cancel'));

  beforeEach(() => {
    prismaMock.order.findUnique.mockResolvedValue(pedido());
    prismaMock.order.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.product.update.mockResolvedValue({});
  });

  it('reembolsa el pago con una clave de idempotencia propia del pedido', async () => {
    const res = await cancelar();

    expect(res.status).toBe(200);
    expect(stripeMock.refunds.create).toHaveBeenCalledWith(
      { payment_intent: PI },
      { idempotencyKey: 'cancelacion-40' }
    );
    expect(res.body.data).not.toHaveProperty('reembolsoPendiente');
  });

  it('si el reembolso falla, el pedido queda cancelado y se avisa', async () => {
    stripeMock.refunds.create.mockRejectedValue(new Error('Stripe caido'));

    const res = await cancelar();

    expect(res.status).toBe(200);
    expect(res.body.data.reembolsoPendiente).toBe(true);
    expect(prismaMock.order.updateMany).toHaveBeenCalled();
    expect(prismaMock.product.update).toHaveBeenCalled();
  });

  it('un pedido sin pago de Stripe (simulado) no reembolsa', async () => {
    prismaMock.order.findUnique.mockResolvedValue(pedido({ paymentRef: null }));

    const res = await cancelar();

    expect(res.status).toBe(200);
    expect(stripeMock.refunds.create).not.toHaveBeenCalled();
  });

  it('si Stripe ya no esta configurado, avisa que el reembolso esta pendiente', async () => {
    config.stripe = null;

    const res = await cancelar();

    expect(res.status).toBe(200);
    expect(res.body.data.reembolsoPendiente).toBe(true);
    expect(stripeMock.refunds.create).not.toHaveBeenCalled();
  });

  it('no reembolsa si la cancelacion no se pudo hacer (pedido enviado)', async () => {
    prismaMock.order.findUnique.mockResolvedValue(pedido({ estado: 'ENVIADO' }));

    const res = await cancelar();

    expect(res.status).toBe(409);
    expect(stripeMock.refunds.create).not.toHaveBeenCalled();
  });
});
