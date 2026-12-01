import { prisma } from '../config/prisma.js';
import { logger } from '../utils/logger.js';
import { stripeActivo, listarPagosCobrados, refund, ORIGEN } from './payment.service.js';

// Concilia pagos y pedidos. Si alguien paga y cierra el navegador antes de que se cree
// el pedido, el cobro queda sin pedido: este barrido lo detecta y lo reembolsa.
//
// Se hace por barrido y no con un webhook porque payment_intent.succeeded llega en el
// mismo instante en que el navegador pide crear el pedido, y desde ahi no se puede
// distinguir "el pedido esta en camino" de "el usuario se fue". Pasado un margen si.

// Un pedido normal se crea en segundos; el margen deja tiempo tambien a los reintentos
const MARGEN_MS = 30 * 60 * 1000;
// Hasta donde mirar hacia atras (cubre caidas largas del servidor)
const VENTANA_MS = 3 * 24 * 60 * 60 * 1000;
const MAX_REVISADOS = 500;
const CADA_MS = 15 * 60 * 1000;
const PRIMERA_PASADA_MS = 60 * 1000;

const reembolsado = (pago) => {
  const cargo = pago.latest_charge;
  return Boolean(cargo && typeof cargo === 'object' && (cargo.refunded || cargo.amount_refunded > 0));
};

export const reconciliarPagosHuerfanos = async ({ ahora = Date.now() } = {}) => {
  const resumen = { revisados: 0, reembolsados: 0, errores: 0 };
  if (!stripeActivo()) return resumen;

  const hasta = Math.floor((ahora - MARGEN_MS) / 1000);
  const desde = Math.floor((ahora - VENTANA_MS) / 1000);

  try {
    for await (const pago of listarPagosCobrados({ desde, hasta })) {
      if (resumen.revisados >= MAX_REVISADOS) break;
      resumen.revisados += 1;

      // Solo pagos de esta tienda (los marca createIntent), cobrados y sin devolver
      if (pago.status !== 'succeeded' || pago.metadata?.origen !== ORIGEN || reembolsado(pago)) continue;

      const pedido = await prisma.order.findUnique({ where: { paymentRef: pago.id } });
      if (pedido) continue;

      try {
        // Misma clave que usa createFromCart: si ya se reembolso, Stripe no devuelve dos veces
        await refund(pago.id, `sin-pedido-${pago.id}`);
        resumen.reembolsados += 1;
        logger.warn(`Pago ${pago.id} sin pedido tras 30 min: reembolsado (usuario ${pago.metadata.userId})`);
      } catch (err) {
        resumen.errores += 1;
        logger.error(`REEMBOLSO PENDIENTE: pago ${pago.id} sin pedido y no se pudo devolver (${err.message})`);
      }
    }
  } catch (err) {
    resumen.errores += 1;
    logger.error(`No se pudo conciliar los pagos con Stripe: ${err.message}`);
  }

  return resumen;
};

/**
 * Programa la conciliacion mientras el servidor este vivo. Devuelve una funcion para
 * detenerla, o null si Stripe no esta configurado (no hay nada que conciliar).
 */
export const iniciarConciliacion = () => {
  if (!stripeActivo()) return null;

  let enCurso = false;
  const ejecutar = async () => {
    if (enCurso) return;
    enCurso = true;
    try {
      const r = await reconciliarPagosHuerfanos();
      if (r.reembolsados > 0 || r.errores > 0) {
        logger.info(`Conciliacion de pagos: ${JSON.stringify(r)}`);
      }
    } finally {
      enCurso = false;
    }
  };

  const primera = setTimeout(ejecutar, PRIMERA_PASADA_MS);
  const periodica = setInterval(ejecutar, CADA_MS);
  // No deben impedir que el proceso termine
  primera.unref();
  periodica.unref();

  return () => {
    clearTimeout(primera);
    clearInterval(periodica);
  };
};
