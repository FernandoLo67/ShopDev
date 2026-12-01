import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { config, createIntent } from '../controllers/payment.controller.js';
import { authenticate } from '../middlewares/auth.js';
import { env } from '../config/env.js';

const router = Router();

// Cada intencion de pago crea un objeto en Stripe: se limita para evitar abusos
const intentLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: env.isProd ? 30 : 300,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { status: 'error', message: 'Demasiadas solicitudes, intenta mas tarde' },
});

router.get('/config', config);
router.post('/intent', authenticate, intentLimiter, createIntent);

export default router;
