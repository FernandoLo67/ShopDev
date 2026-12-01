import fs from 'node:fs';
import { validationResult } from 'express-validator';
import { ApiError } from '../utils/ApiError.js';

export const validate = (rules) => [
  ...rules,
  (req, _res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      // Si la peticion traia una imagen (multer ya la guardo), se descarta:
      // no tiene sentido conservar un archivo de una peticion rechazada.
      if (req.file?.path) {
        try {
          fs.unlinkSync(req.file.path);
        } catch {
          // best-effort
        }
      }
      const details = errors.array().map((e) => ({ campo: e.path, mensaje: e.msg }));
      throw ApiError.badRequest('Datos invalidos', details);
    }
    next();
  },
];
