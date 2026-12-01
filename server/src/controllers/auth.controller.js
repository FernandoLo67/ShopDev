import { asyncHandler } from '../middlewares/asyncHandler.js';
import * as authService from '../services/auth.service.js';
import { created, success } from '../utils/response.js';

export const register = asyncHandler(async (req, res) => {
  const { nombre, email, password } = req.body;
  const result = await authService.register({ nombre, email, password });
  return created(res, result);
});

export const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  const result = await authService.login({ email, password });
  return success(res, result);
});

export const me = asyncHandler(async (req, res) => {
  const user = await authService.getProfile(req.user.id);
  return success(res, user);
});

export const updateMe = asyncHandler(async (req, res) => {
  const { nombre, email, currentPassword, newPassword } = req.body;
  const result = await authService.updateProfile(req.user.id, {
    nombre,
    email,
    currentPassword,
    newPassword,
  });
  return success(res, result);
});

export const forgotPassword = asyncHandler(async (req, res) => {
  await authService.forgotPassword(req.body.email);
  return success(res, {
    message: 'Si el email esta registrado, recibiras un enlace para restablecer tu contrasena',
  });
});

export const resetPassword = asyncHandler(async (req, res) => {
  const { token, password } = req.body;
  await authService.resetPassword({ token, password });
  return success(res, { message: 'Contrasena actualizada. Ya puedes iniciar sesion' });
});

export default { register, login, me, updateMe, forgotPassword, resetPassword };
