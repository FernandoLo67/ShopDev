import { body } from 'express-validator';

export const registerRules = [
  body('nombre')
    .trim()
    .notEmpty()
    .withMessage('El nombre es obligatorio')
    .isLength({ max: 100 })
    .withMessage('El nombre no debe superar 100 caracteres'),
  body('email')
    .trim()
    .notEmpty()
    .withMessage('El email es obligatorio')
    .isEmail()
    .withMessage('El email no es valido')
    .normalizeEmail(),
  body('password')
    .notEmpty()
    .withMessage('La contrasena es obligatoria')
    .isLength({ min: 8 })
    .withMessage('La contrasena debe tener al menos 8 caracteres')
    .isLength({ max: 72 })
    .withMessage('La contrasena no debe superar 72 caracteres'),
];

export const loginRules = [
  body('email')
    .trim()
    .notEmpty()
    .withMessage('El email es obligatorio')
    .isEmail()
    .withMessage('El email no es valido')
    .normalizeEmail(),
  body('password')
    .notEmpty()
    .withMessage('La contrasena es obligatoria'),
];

export const updateProfileRules = [
  body('nombre')
    .optional()
    .trim()
    .notEmpty()
    .withMessage('El nombre no puede estar vacio')
    .isLength({ max: 100 })
    .withMessage('El nombre no debe superar 100 caracteres'),
  body('email')
    .optional()
    .trim()
    .isEmail()
    .withMessage('El email no es valido')
    .normalizeEmail(),
  body('currentPassword')
    .optional()
    .isString()
    .withMessage('La contrasena actual no es valida'),
  body('newPassword')
    .optional()
    .isLength({ min: 8 })
    .withMessage('La contrasena nueva debe tener al menos 8 caracteres')
    .isLength({ max: 72 })
    .withMessage('La contrasena nueva no debe superar 72 caracteres'),
];

export const forgotPasswordRules = [
  body('email')
    .trim()
    .notEmpty()
    .withMessage('El email es obligatorio')
    .isEmail()
    .withMessage('El email no es valido')
    .normalizeEmail(),
];

export const resetPasswordRules = [
  body('token')
    .isString()
    .withMessage('El token es obligatorio')
    .matches(/^[a-f0-9]{64}$/)
    .withMessage('El token no es valido'),
  body('password')
    .notEmpty()
    .withMessage('La contrasena es obligatoria')
    .isLength({ min: 8 })
    .withMessage('La contrasena debe tener al menos 8 caracteres')
    .isLength({ max: 72 })
    .withMessage('La contrasena no debe superar 72 caracteres'),
];
