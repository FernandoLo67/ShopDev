import { describe, it, expect, beforeEach, vi } from 'vitest';
import crypto from 'node:crypto';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { prismaMock, resetPrismaMock } from '../helpers/prismaMock.js';

vi.mock('../../src/config/prisma.js', () => ({ prisma: prismaMock }));

const sendMail = vi.hoisted(() => vi.fn().mockResolvedValue({ enviado: true }));
vi.mock('../../src/utils/mailer.js', () => ({ sendMail }));

const { default: app } = await import('../../src/app.js');
const { env } = await import('../../src/config/env.js');

const PASSWORD_ACTUAL = 'Password123';
const hash = bcrypt.hashSync(PASSWORD_ACTUAL, 4);

const USUARIO = {
  id: 1,
  nombre: 'Ana Cliente',
  email: 'ana@test.com',
  rol: 'CLIENTE',
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  tokenVersion: 0,
};

const firmar = (payload = {}) =>
  jwt.sign(
    { id: USUARIO.id, email: USUARIO.email, rol: USUARIO.rol, ...payload },
    env.jwtSecret,
    { algorithm: 'HS256', expiresIn: '1h' }
  );

const sha256 = (valor) => crypto.createHash('sha256').update(valor).digest('hex');

beforeEach(() => {
  resetPrismaMock();
  sendMail.mockClear();
  // authenticate y updateProfile leen al usuario; el hash solo importa en updateProfile
  prismaMock.user.findUnique.mockResolvedValue({ ...USUARIO, passwordHash: hash });
});

describe('revocacion de tokens (tokenVersion)', () => {
  it('acepta un token sin tv mientras el usuario siga en version 0 (tokens anteriores)', async () => {
    const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${firmar()}`);

    expect(res.status).toBe(200);
  });

  it('acepta un token cuya version coincide con la del usuario', async () => {
    prismaMock.user.findUnique.mockResolvedValue({ ...USUARIO, tokenVersion: 3 });

    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${firmar({ tv: 3 })}`);

    expect(res.status).toBe(200);
  });

  it('responde 401 si la contrasena cambio despues de emitir el token', async () => {
    prismaMock.user.findUnique.mockResolvedValue({ ...USUARIO, tokenVersion: 1 });

    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${firmar({ tv: 0 })}`);

    expect(res.status).toBe(401);
    expect(res.body.message).toMatch(/sesion cerrada/i);
  });

  it('/me nunca pide tokenVersion ni passwordHash a la base de datos', async () => {
    await request(app).get('/api/auth/me').set('Authorization', `Bearer ${firmar()}`);

    // El mock no aplica el select, asi que se comprueba lo que se le pidio a Prisma
    const llamadas = prismaMock.user.findUnique.mock.calls.map(([arg]) => arg.select ?? {});
    const getProfile = llamadas[llamadas.length - 1];
    expect(getProfile).not.toHaveProperty('tokenVersion');
    expect(getProfile).not.toHaveProperty('passwordHash');
  });
});

describe('PUT /api/auth/me', () => {
  const actualizar = (cuerpo) =>
    request(app).put('/api/auth/me').set('Authorization', `Bearer ${firmar()}`).send(cuerpo);

  it('cambia el nombre sin pedir la contrasena', async () => {
    prismaMock.user.update.mockResolvedValue({ ...USUARIO, nombre: 'Ana Maria' });

    const res = await actualizar({ nombre: 'Ana Maria' });

    expect(res.status).toBe(200);
    expect(res.body.data.user.nombre).toBe('Ana Maria');
    expect(prismaMock.user.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { nombre: 'Ana Maria' } })
    );
  });

  it('exige la contrasena actual para cambiar el email', async () => {
    const res = await actualizar({ email: 'nuevo@test.com' });

    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/contrasena actual/i);
    expect(prismaMock.user.update).not.toHaveBeenCalled();
  });

  it('rechaza el cambio si la contrasena actual es incorrecta', async () => {
    const res = await actualizar({ newPassword: 'OtraClave456', currentPassword: 'incorrecta' });

    expect(res.status).toBe(400);
    expect(prismaMock.user.update).not.toHaveBeenCalled();
  });

  it('cambia el email normalizado con la contrasena correcta', async () => {
    prismaMock.user.findUnique
      .mockResolvedValueOnce({ ...USUARIO }) // authenticate
      .mockResolvedValueOnce({ ...USUARIO, passwordHash: hash }) // updateProfile: usuario
      .mockResolvedValueOnce(null); // updateProfile: email libre
    prismaMock.user.update.mockResolvedValue({ ...USUARIO, email: 'nuevo@test.com' });

    const res = await actualizar({ email: 'Nuevo@Test.com', currentPassword: PASSWORD_ACTUAL });

    expect(res.status).toBe(200);
    expect(prismaMock.user.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { email: 'nuevo@test.com' } })
    );
  });

  it('responde 409 si el email ya lo usa otra cuenta', async () => {
    prismaMock.user.findUnique
      .mockResolvedValueOnce({ ...USUARIO })
      .mockResolvedValueOnce({ ...USUARIO, passwordHash: hash })
      .mockResolvedValueOnce({ id: 99, email: 'nuevo@test.com' });

    const res = await actualizar({ email: 'nuevo@test.com', currentPassword: PASSWORD_ACTUAL });

    expect(res.status).toBe(409);
    expect(prismaMock.user.update).not.toHaveBeenCalled();
  });

  it('al cambiar la contrasena sube tokenVersion y devuelve un token vigente', async () => {
    prismaMock.user.update.mockResolvedValue({ ...USUARIO, tokenVersion: 1 });

    const res = await actualizar({ currentPassword: PASSWORD_ACTUAL, newPassword: 'OtraClave456' });

    expect(res.status).toBe(200);
    const { data } = prismaMock.user.update.mock.calls[0][0];
    expect(data.tokenVersion).toEqual({ increment: 1 });
    expect(await bcrypt.compare('OtraClave456', data.passwordHash)).toBe(true);

    const payload = jwt.verify(res.body.data.token, env.jwtSecret);
    expect(payload.tv).toBe(1);
  });

  it('valida la longitud de la contrasena nueva', async () => {
    const res = await actualizar({ currentPassword: PASSWORD_ACTUAL, newPassword: 'corta' });

    expect(res.status).toBe(400);
  });

  it('responde 401 sin token', async () => {
    const res = await request(app).put('/api/auth/me').send({ nombre: 'X' });

    expect(res.status).toBe(401);
  });
});

describe('POST /api/auth/forgot-password', () => {
  it('guarda solo el hash del token y envia el enlace por correo', async () => {
    prismaMock.user.findUnique.mockResolvedValue({ ...USUARIO, passwordHash: hash });
    prismaMock.passwordResetToken.create.mockResolvedValue({});

    const res = await request(app).post('/api/auth/forgot-password').send({ email: 'Ana@Test.com' });

    expect(res.status).toBe(200);

    const { text, to } = sendMail.mock.calls[0][0];
    expect(to).toBe('ana@test.com');
    const token = text.match(/token=([a-f0-9]{64})/)[1];

    const guardado = prismaMock.passwordResetToken.create.mock.calls[0][0].data;
    expect(guardado.tokenHash).toBe(sha256(token));
    expect(guardado.tokenHash).not.toBe(token);
    expect(guardado.expiresAt.getTime()).toBeGreaterThan(Date.now());
  });

  it('descarta los enlaces anteriores sin usar', async () => {
    prismaMock.user.findUnique.mockResolvedValue({ ...USUARIO, passwordHash: hash });

    await request(app).post('/api/auth/forgot-password').send({ email: 'ana@test.com' });

    expect(prismaMock.passwordResetToken.deleteMany).toHaveBeenCalledWith({
      where: { userId: 1, usedAt: null },
    });
  });

  it('responde igual y no envia nada si el email no esta registrado', async () => {
    prismaMock.user.findUnique.mockResolvedValue(null);

    const res = await request(app).post('/api/auth/forgot-password').send({ email: 'nadie@test.com' });

    expect(res.status).toBe(200);
    expect(res.body.data.message).toMatch(/si el email esta registrado/i);
    expect(sendMail).not.toHaveBeenCalled();
    expect(prismaMock.passwordResetToken.create).not.toHaveBeenCalled();
  });

  it('responde 400 con un email invalido', async () => {
    const res = await request(app).post('/api/auth/forgot-password').send({ email: 'no-es-email' });

    expect(res.status).toBe(400);
  });
});

describe('POST /api/auth/reset-password', () => {
  const TOKEN = 'a'.repeat(64);
  const registroValido = () => ({
    id: 7,
    userId: 1,
    tokenHash: sha256(TOKEN),
    expiresAt: new Date(Date.now() + 60_000),
    usedAt: null,
  });

  const restablecer = (cuerpo) => request(app).post('/api/auth/reset-password').send(cuerpo);

  it('cambia la contrasena, marca el token como usado e invalida las sesiones', async () => {
    prismaMock.passwordResetToken.findUnique.mockResolvedValue(registroValido());
    prismaMock.passwordResetToken.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.user.update.mockResolvedValue({});

    const res = await restablecer({ token: TOKEN, password: 'NuevaClave789' });

    expect(res.status).toBe(200);
    expect(prismaMock.passwordResetToken.findUnique).toHaveBeenCalledWith({
      where: { tokenHash: sha256(TOKEN) },
    });
    const { data, where } = prismaMock.user.update.mock.calls[0][0];
    expect(where).toEqual({ id: 1 });
    expect(data.tokenVersion).toEqual({ increment: 1 });
    expect(await bcrypt.compare('NuevaClave789', data.passwordHash)).toBe(true);
  });

  it('rechaza un token que no existe', async () => {
    prismaMock.passwordResetToken.findUnique.mockResolvedValue(null);

    const res = await restablecer({ token: TOKEN, password: 'NuevaClave789' });

    expect(res.status).toBe(400);
    expect(prismaMock.user.update).not.toHaveBeenCalled();
  });

  it('rechaza un token expirado', async () => {
    prismaMock.passwordResetToken.findUnique.mockResolvedValue({
      ...registroValido(),
      expiresAt: new Date(Date.now() - 1000),
    });

    const res = await restablecer({ token: TOKEN, password: 'NuevaClave789' });

    expect(res.status).toBe(400);
    expect(prismaMock.user.update).not.toHaveBeenCalled();
  });

  it('rechaza un token ya usado', async () => {
    prismaMock.passwordResetToken.findUnique.mockResolvedValue({
      ...registroValido(),
      usedAt: new Date(),
    });

    const res = await restablecer({ token: TOKEN, password: 'NuevaClave789' });

    expect(res.status).toBe(400);
    expect(prismaMock.user.update).not.toHaveBeenCalled();
  });

  it('si otra peticion reclama el token a la vez, no cambia la contrasena', async () => {
    prismaMock.passwordResetToken.findUnique.mockResolvedValue(registroValido());
    prismaMock.passwordResetToken.updateMany.mockResolvedValue({ count: 0 });

    const res = await restablecer({ token: TOKEN, password: 'NuevaClave789' });

    expect(res.status).toBe(400);
    expect(prismaMock.user.update).not.toHaveBeenCalled();
  });

  it('valida el formato del token y la longitud de la contrasena', async () => {
    expect((await restablecer({ token: 'corto', password: 'NuevaClave789' })).status).toBe(400);
    expect((await restablecer({ token: TOKEN, password: 'corta' })).status).toBe(400);
  });
});
