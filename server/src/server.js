import app from './app.js';
import { env } from './config/env.js';
import { prisma } from './config/prisma.js';
import { logger } from './utils/logger.js';
import { iniciarConciliacion } from './services/reconcile.service.js';

const SHUTDOWN_TIMEOUT_MS = 10_000;

const server = app.listen(env.port, () => {
  logger.info(`Servidor corriendo en http://localhost:${env.port} [${env.nodeEnv}]`);
});

// Reembolsa los pagos de Stripe que quedaron sin pedido (null si Stripe no esta configurado)
const detenerConciliacion = iniciarConciliacion();

const shutdown = async (signal) => {
  logger.info(`${signal} recibido — cerrando servidor...`);
  detenerConciliacion?.();

  const forceExit = setTimeout(() => {
    logger.error('Cierre forzado por timeout');
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS);

  server.close(async () => {
    await prisma.$disconnect();
    clearTimeout(forceExit);
    logger.info('Servidor cerrado correctamente');
    process.exit(0);
  });
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
