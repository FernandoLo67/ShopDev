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
  jwt.sign({ id: u.id, email: u.email, rol: u.rol }, env.jwtSecret, { algorithm: 'HS256', expiresIn: '1h' });
const como = (req, usuario) => req.set('Authorization', `Bearer ${tokenDe(usuario)}`);

const PEDIDO = {
  id: 40,
  userId: 1,
  estado: 'PAGADO',
  total: '567.00',
  paymentRef: 'pi_3Referencia12345',
  items: [{ productId: 3, cantidad: 2 }],
  user: { id: 1, nombre: 'Ana', email: 'ana@test.com' },
};

beforeEach(() => {
  resetPrismaMock();
  prismaMock.user.findUnique.mockImplementation(async ({ where }) =>
    [CLIENTE, ADMIN].find((u) => u.id === where.id) ?? null
  );
  prismaMock.order.findUnique.mockResolvedValue(PEDIDO);
  prismaMock.order.findMany.mockResolvedValue([PEDIDO]);
  prismaMock.order.count.mockResolvedValue(1);
  prismaMock.order.updateMany.mockResolvedValue({ count: 1 });
  prismaMock.product.update.mockResolvedValue({});
});

// La referencia del pago (id de Stripe) es un dato interno: el cliente no la necesita
describe('referencia de pago en las respuestas de pedidos', () => {
  it('un cliente no la ve en el detalle de su pedido', async () => {
    const res = await como(request(app).get('/api/orders/40'), CLIENTE);

    expect(res.status).toBe(200);
    expect(res.body.data).not.toHaveProperty('paymentRef');
    expect(JSON.stringify(res.body)).not.toContain('pi_3Referencia');
  });

  it('un cliente no la ve en su historial', async () => {
    const res = await como(request(app).get('/api/orders'), CLIENTE);

    expect(res.body.data[0]).not.toHaveProperty('paymentRef');
  });

  it('un cliente no la ve al cancelar su pedido', async () => {
    const res = await como(request(app).post('/api/orders/40/cancel'), CLIENTE);

    expect(res.status).toBe(200);
    expect(res.body.data).not.toHaveProperty('paymentRef');
  });

  it('un administrador si la ve en el detalle', async () => {
    const res = await como(request(app).get('/api/orders/40'), ADMIN);

    expect(res.body.data.paymentRef).toBe('pi_3Referencia12345');
  });

  it('un administrador si la ve en el listado de todos los pedidos', async () => {
    const res = await como(request(app).get('/api/orders/all'), ADMIN);

    expect(res.body.data[0].paymentRef).toBe('pi_3Referencia12345');
  });

  it('el resto del pedido llega completo al cliente', async () => {
    const res = await como(request(app).get('/api/orders/40'), CLIENTE);

    expect(res.body.data).toMatchObject({ id: 40, estado: 'PAGADO', total: '567.00' });
  });
});
