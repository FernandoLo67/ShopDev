import Stripe from 'stripe';
import { prisma } from '../config/prisma.js';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';
import { logger } from '../utils/logger.js';
import { totalDeLineas, aCentavos, faltantesDeStock } from '../utils/cart.js';

// El pago con tarjeta nunca pasa por este servidor: el navegador lo confirma
// directamente con Stripe y aqui solo se crea la intencion de pago y se verifica
// despues, consultando a Stripe, que de verdad se cobro lo que corresponde.

export const MONEDA = 'gtq';

// Marca los pagos de esta tienda: si la cuenta de Stripe se comparte con otra aplicacion,
// la conciliacion solo debe tocar los que ella misma creo.
export const ORIGEN = 'shopdev';

export const stripeActivo = () => env.stripe !== null;

let cliente;
const getStripe = () => {
  if (!stripeActivo()) {
    throw ApiError.badRequest('Los pagos con Stripe no estan configurados');
  }
  if (!cliente) {
    cliente = new Stripe(env.stripe.secretKey, { timeout: 15_000, maxNetworkRetries: 1 });
  }
  return cliente;
};

export const getConfig = () =>
  stripeActivo()
    ? { provider: 'stripe', publishableKey: env.stripe.publishableKey, currency: MONEDA }
    : { provider: 'simulated', publishableKey: null, currency: MONEDA };

const errorDeStripe = (err, mensaje) => {
  if (err instanceof ApiError) return err;
  logger.error(`Stripe: ${err.type || err.name}: ${err.message}`);
  return new ApiError(502, mensaje);
};

export const createIntent = async (userId) => {
  const stripe = getStripe();

  const items = await prisma.cartItem.findMany({
    where: { userId },
    include: { product: true },
  });

  if (items.length === 0) {
    throw ApiError.badRequest('El carrito esta vacio');
  }

  const faltantes = faltantesDeStock(items);
  if (faltantes.length > 0) {
    throw ApiError.conflict('Stock insuficiente para algunos productos', faltantes);
  }

  const amount = aCentavos(totalDeLineas(items));

  try {
    const intent = await stripe.paymentIntents.create({
      amount,
      currency: MONEDA,
      automatic_payment_methods: { enabled: true },
      metadata: { userId: String(userId), origen: ORIGEN },
    });
    return { clientSecret: intent.client_secret, paymentIntentId: intent.id, amount };
  } catch (err) {
    throw errorDeStripe(err, 'No se pudo iniciar el pago. Intenta de nuevo');
  }
};

/**
 * Consulta el pago a Stripe y comprueba que sea de este usuario, en la moneda
 * esperada y que ya este cobrado. El importe lo compara el llamador con el
 * total real del carrito.
 */
export const verifyIntent = async (userId, intentId) => {
  const stripe = getStripe();

  let intent;
  try {
    // Se expande el cargo: un pago reembolsado sigue figurando como "succeeded" en el
    // intent, y solo el cargo dice cuanto se devolvio.
    intent = await stripe.paymentIntents.retrieve(intentId, { expand: ['latest_charge'] });
  } catch (err) {
    if (err.code === 'resource_missing' || err.statusCode === 404) {
      throw ApiError.badRequest('El pago indicado no existe');
    }
    throw errorDeStripe(err, 'No se pudo verificar el pago. Intenta de nuevo');
  }

  if (intent.metadata?.userId !== String(userId)) {
    logger.warn(`Pago ${intent.id} usado por un usuario distinto (${userId})`);
    throw ApiError.forbidden('Este pago no pertenece a tu cuenta');
  }

  if (intent.currency !== MONEDA) {
    throw ApiError.badRequest('La moneda del pago no es valida');
  }

  if (intent.status !== 'succeeded') {
    throw new ApiError(402, 'El pago no se completo');
  }

  // Sin esto, un pago ya devuelto (por ejemplo tras un error que provoco el reembolso
  // automatico) se podria reutilizar para obtener un pedido gratis.
  const cargo = intent.latest_charge;
  if (cargo && typeof cargo === 'object' && (cargo.refunded || cargo.amount_refunded > 0)) {
    logger.warn(`Intento de usar el pago ya reembolsado ${intent.id} (usuario ${userId})`);
    throw ApiError.badRequest('Este pago ya fue reembolsado');
  }

  return intent;
};

export const refund = async (intentId, idempotencyKey) => {
  const stripe = getStripe();
  return stripe.refunds.create({ payment_intent: intentId }, { idempotencyKey });
};

// Pagos cobrados por esta tienda en un rango de fechas (segundos Unix). Stripe pagina
// solo: el iterador pide la pagina siguiente cuando hace falta.
export async function* listarPagosCobrados({ desde, hasta }) {
  const stripe = getStripe();
  yield* stripe.paymentIntents.list({
    created: { gte: desde, lte: hasta },
    limit: 100,
    expand: ['data.latest_charge'],
  });
}
