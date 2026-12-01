import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { prisma } from '../config/prisma.js';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';
import { logger } from '../utils/logger.js';
import { sendMail } from '../utils/mailer.js';

const USER_SELECT = {
  id: true,
  nombre: true,
  email: true,
  rol: true,
  createdAt: true,
};

const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;

const DUMMY_HASH = '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';

const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

// tv (token version) permite invalidar los JWT emitidos antes de un cambio de contrasena
const signToken = (user) =>
  jwt.sign(
    { id: user.id, email: user.email, rol: user.rol, tv: user.tokenVersion ?? 0 },
    env.jwtSecret,
    { algorithm: 'HS256', expiresIn: env.jwtExpiresIn },
  );

export const register = async ({ nombre, email, password }) => {
  const normalizedEmail = email.trim().toLowerCase();

  const existing = await prisma.user.findUnique({ where: { email: normalizedEmail } });
  if (existing) {
    throw ApiError.conflict('El email ya esta registrado');
  }

  const passwordHash = await bcrypt.hash(password, env.bcryptRounds);

  const user = await prisma.user.create({
    data: { nombre, email: normalizedEmail, passwordHash, rol: 'CLIENTE' },
    select: USER_SELECT,
  });

  const token = signToken(user);
  return { user, token };
};

export const login = async ({ email, password }) => {
  const normalizedEmail = email.trim().toLowerCase();

  const user = await prisma.user.findUnique({ where: { email: normalizedEmail } });

  const hash = user ? user.passwordHash : DUMMY_HASH;
  const valid = await bcrypt.compare(password, hash);

  if (!user || !valid) {
    logger.warn(`Login fallido para: ${normalizedEmail}`);
    throw ApiError.unauthorized('Credenciales invalidas');
  }

  const token = signToken(user);

  return {
    user: {
      id: user.id,
      nombre: user.nombre,
      email: user.email,
      rol: user.rol,
      createdAt: user.createdAt,
    },
    token,
  };
};

export const getProfile = async (userId) => {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: USER_SELECT,
  });

  if (!user) {
    throw ApiError.notFound('Usuario no encontrado');
  }

  return user;
};

export const updateProfile = async (userId, { nombre, email, currentPassword, newPassword }) => {
  const user = await prisma.user.findUnique({ where: { id: userId } });

  if (!user) {
    throw ApiError.notFound('Usuario no encontrado');
  }

  const data = {};
  const cambiaEmail = email !== undefined && email.trim().toLowerCase() !== user.email;
  const cambiaPassword = newPassword !== undefined;

  // Cambiar el email o la contrasena exige demostrar que se conoce la actual
  if (cambiaEmail || cambiaPassword) {
    const valida = currentPassword
      ? await bcrypt.compare(currentPassword, user.passwordHash)
      : false;
    if (!valida) {
      throw ApiError.badRequest('La contrasena actual no es correcta');
    }
  }

  if (nombre !== undefined) {
    data.nombre = nombre;
  }

  if (cambiaEmail) {
    const normalizedEmail = email.trim().toLowerCase();
    const existing = await prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (existing && existing.id !== userId) {
      throw ApiError.conflict('El email ya esta registrado');
    }
    data.email = normalizedEmail;
  }

  if (cambiaPassword) {
    data.passwordHash = await bcrypt.hash(newPassword, env.bcryptRounds);
    // Cierra las demas sesiones; esta recibe un token nuevo
    data.tokenVersion = { increment: 1 };
  }

  const updated = await prisma.user.update({
    where: { id: userId },
    data,
    select: { ...USER_SELECT, tokenVersion: true },
  });

  const { tokenVersion: _tokenVersion, ...safeUser } = updated;
  return { user: safeUser, token: signToken(updated) };
};

export const forgotPassword = async (email) => {
  const normalizedEmail = email.trim().toLowerCase();
  const user = await prisma.user.findUnique({ where: { email: normalizedEmail } });

  // La respuesta es la misma exista o no la cuenta, para no revelar quien esta registrado
  if (!user) {
    logger.warn(`Recuperacion solicitada para un email no registrado: ${normalizedEmail}`);
    return;
  }

  const token = crypto.randomBytes(32).toString('hex');

  await prisma.passwordResetToken.deleteMany({ where: { userId: user.id, usedAt: null } });
  await prisma.passwordResetToken.create({
    data: {
      userId: user.id,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + RESET_TOKEN_TTL_MS),
    },
  });

  const enlace = `${env.clientUrl}/reset-password?token=${token}`;

  await sendMail({
    to: user.email,
    subject: 'Restablece tu contrasena de ShopDev',
    text: [
      `Hola ${user.nombre},`,
      '',
      'Recibimos una solicitud para restablecer tu contrasena. Abre este enlace (vale 1 hora):',
      enlace,
      '',
      'Si no fuiste tu, ignora este mensaje: tu contrasena no cambiara.',
    ].join('\n'),
  });
};

export const resetPassword = async ({ token, password }) => {
  const registro = await prisma.passwordResetToken.findUnique({
    where: { tokenHash: hashToken(token) },
  });

  if (!registro || registro.usedAt || registro.expiresAt < new Date()) {
    throw ApiError.badRequest('El enlace de recuperacion no es valido o ya expiro');
  }

  const passwordHash = await bcrypt.hash(password, env.bcryptRounds);

  await prisma.$transaction(async (tx) => {
    // updateMany con usedAt:null evita que dos peticiones usen el mismo token a la vez
    const reclamado = await tx.passwordResetToken.updateMany({
      where: { id: registro.id, usedAt: null },
      data: { usedAt: new Date() },
    });

    if (reclamado.count === 0) {
      throw ApiError.badRequest('El enlace de recuperacion no es valido o ya expiro');
    }

    await tx.user.update({
      where: { id: registro.userId },
      data: { passwordHash, tokenVersion: { increment: 1 } },
    });
  });
};
