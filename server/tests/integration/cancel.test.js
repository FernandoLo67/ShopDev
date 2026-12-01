import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { prismaMock, resetPrismaMock } from '../helpers/prismaMock.js';

vi.mock('../../src/config/prisma.js', () => ({ prisma: prismaMock }));

const { default: app } = await import('../../src/app.js');
const { env } = await import('../../src/config/env.js');

const CLIENTE = { id: 1, nombre: 'Ana', email: 'ana@test.com', rol: 'CLIENTE' };
const ADMIN = { id: 9, nombre: 'Admin', email: 'admin@test.com', rol: 'ADMIN' };

const tokenDe = (u) =>
  jwt.sign({ id: u.id, email: u.email, rol: u.rol }, env.jwtSecret, {
    algorithm: 'HS256',
    expiresIn: '1h',
  });

const pedido = (extra = {}) => ({
  id: 40,
  userId: CLIENTE.id,
  estado: 'PAGADO',
  total: '59.97',
  items: [
    { productId: 8, cantidad: 1 },
    { productId: 3, cantidad: 2 },
  ],
  ...extra,
});

const cancelar = (usuario = CLIENTE, id = 40) =>
  request(app).post(`/api/orders/${id}/cancel`).set('Authorization', `Bearer ${tokenDe(usuario)}`);

beforeEach(() => {
  resetPrismaMock();
  prismaMock.user.findUnique.mockImplementation(async ({ where }) =>
    [CLIENTE, ADMIN].find((u) => u.id === where.id) ?? null
  );
  prismaMock.order.findUnique.mockResolvedValue(pedido());
  prismaMock.order.updateMany.mockResolvedValue({ count: 1 });
  prismaMock.product.update.mockResolvedValue({});
});

describe('POST /api/orders/:id/cancel', () => {
  it('el dueno cancela su pedido pagado y se devuelve el stock', async () => {
    const res = await cancelar();

    expect(res.status).toBe(200);
    expect(prismaMock.order.updateMany).toHaveBeenCalledWith({
      where: { id: 40, estado: { in: ['PENDIENTE', 'PAGADO'] } },
      data: { estado: 'CANCELADO' },
    });
    expect(prismaMock.product.update).toHaveBeenCalledTimes(2);
    expect(prismaMock.product.update).toHaveBeenCalledWith({
      where: { id: 3 },
      data: { stock: { increment: 2 } },
    });
    expect(prismaMock.product.update).toHaveBeenCalledWith({
      where: { id: 8 },
      data: { stock: { increment: 1 } },
    });
  });

  it('actualiza los productos en orden de id para evitar interbloqueos', async () => {
    await cancelar();

    const ids = prismaMock.product.update.mock.calls.map(([arg]) => arg.where.id);
    expect(ids).toEqual([3, 8]);
  });

  it('tambien se puede cancelar un pedido pendiente', async () => {
    prismaMock.order.findUnique.mockResolvedValue(pedido({ estado: 'PENDIENTE' }));

    const res = await cancelar();

    expect(res.status).toBe(200);
  });

  it('un ADMIN puede cancelar el pedido de cualquier cliente', async () => {
    const res = await cancelar(ADMIN);

    expect(res.status).toBe(200);
  });

  it('responde 409 si el pedido ya fue enviado y no toca el stock', async () => {
    prismaMock.order.findUnique.mockResolvedValue(pedido({ estado: 'ENVIADO' }));

    const res = await cancelar();

    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/ENVIADO/);
    expect(prismaMock.product.update).not.toHaveBeenCalled();
  });

  it('responde 409 si ya estaba cancelado: el stock no se devuelve dos veces', async () => {
    prismaMock.order.findUnique.mockResolvedValue(pedido({ estado: 'CANCELADO' }));

    const res = await cancelar();

    expect(res.status).toBe(409);
    expect(prismaMock.product.update).not.toHaveBeenCalled();
  });

  it('si el estado cambia entre la lectura y la cancelacion, responde 409 sin devolver stock', async () => {
    prismaMock.order.updateMany.mockResolvedValue({ count: 0 });

    const res = await cancelar();

    expect(res.status).toBe(409);
    expect(prismaMock.product.update).not.toHaveBeenCalled();
  });

  it('responde 404 a un cliente que cancela el pedido de otro', async () => {
    prismaMock.order.findUnique.mockResolvedValue(pedido({ userId: 77 }));

    const res = await cancelar();

    expect(res.status).toBe(404);
    expect(prismaMock.order.updateMany).not.toHaveBeenCalled();
  });

  it('responde 404 si el pedido no existe', async () => {
    prismaMock.order.findUnique.mockResolvedValue(null);

    expect((await cancelar()).status).toBe(404);
  });

  it('responde 401 sin token y 400 con un id invalido', async () => {
    expect((await request(app).post('/api/orders/40/cancel')).status).toBe(401);
    expect((await cancelar(CLIENTE, 'abc')).status).toBe(400);
  });
});

describe('estadisticas con pedidos cancelados', () => {
  it('los ingresos excluyen los pedidos cancelados', async () => {
    prismaMock.order.count.mockResolvedValue(3);
    prismaMock.order.groupBy.mockResolvedValue([
      { estado: 'PAGADO', _count: { _all: 2 } },
      { estado: 'CANCELADO', _count: { _all: 1 } },
    ]);
    prismaMock.order.aggregate.mockResolvedValue({ _sum: { total: '100.00' } });
    prismaMock.product.count.mockResolvedValue(0);
    prismaMock.user.count.mockResolvedValue(1);

    const res = await request(app)
      .get('/api/orders/stats')
      .set('Authorization', `Bearer ${tokenDe(ADMIN)}`);

    expect(res.body.data.pedidosPorEstado.CANCELADO).toBe(1);
    expect(prismaMock.order.aggregate).toHaveBeenCalledWith({
      _sum: { total: true },
      where: { estado: { not: 'CANCELADO' } },
    });
  });
});
