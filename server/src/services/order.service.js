import { prisma } from '../config/prisma.js';
import { ApiError } from '../utils/ApiError.js';
import { logger } from '../utils/logger.js';
import { totalDeLineas, aCentavos, faltantesDeStock } from '../utils/cart.js';
import { clearCart } from './cart.service.js';
import { stripeActivo, verifyIntent, refund } from './payment.service.js';

const ORDER_INCLUDE = {
  items: {
    include: {
      product: {
        select: { id: true, nombre: true, imagenUrl: true },
      },
    },
  },
};

const ADMIN_ORDER_INCLUDE = {
  ...ORDER_INCLUDE,
  user: {
    select: { id: true, nombre: true, email: true },
  },
};

const TRANSICIONES = {
  PENDIENTE: ['PAGADO'],
  PAGADO: ['ENVIADO'],
  ENVIADO: [],
  CANCELADO: [],
};

// Un pedido solo se puede cancelar mientras no haya salido del almacen
const CANCELABLES = ['PENDIENTE', 'PAGADO'];

const processPayment = (payment) => {
  if (payment && payment.numeroTarjeta && payment.expiracion && payment.cvv && payment.titular) {
    return {
      aprobado: true,
      referencia: `SIM-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    };
  }
  return { aprobado: false };
};

// Si ya se cobro y el pedido no se pudo crear, el dinero se devuelve en el acto.
// El cliente recibe el error original, con una nota sobre lo que paso con su pago.
const reembolsarSinPedido = async (intentId, err) => {
  let nota;
  try {
    await refund(intentId, `sin-pedido-${intentId}`);
    nota = 'Tu pago fue reembolsado';
  } catch (errorReembolso) {
    logger.error(
      `REEMBOLSO PENDIENTE: no se pudo devolver el pago ${intentId} (${errorReembolso.message}). Hacerlo a mano en Stripe`
    );
    nota = `No pudimos reembolsar tu pago automaticamente; contacta a soporte con la referencia ${intentId}`;
  }

  if (err instanceof ApiError) {
    throw new ApiError(err.statusCode, `${err.message}. ${nota}`, err.details);
  }
  throw err;
};

export const createFromCart = async (userId, { payment, paymentIntentId } = {}) => {
  let intent = null;

  if (stripeActivo()) {
    // Idempotencia: reintentar con el mismo pago (por ejemplo tras un corte de red)
    // devuelve el pedido ya creado en lugar de duplicarlo o de fallar.
    const previo = await prisma.order.findUnique({
      where: { paymentRef: paymentIntentId },
      include: ORDER_INCLUDE,
    });
    if (previo) {
      if (previo.userId !== userId) {
        throw ApiError.conflict('Este pago ya se uso en otro pedido');
      }
      return previo;
    }

    intent = await verifyIntent(userId, paymentIntentId);
  } else {
    const resultado = processPayment(payment);
    if (!resultado.aprobado) {
      throw ApiError.badRequest('El pago no fue aprobado');
    }
  }

  try {
    return await prisma.$transaction(
      async (tx) => {
        const cartItems = await tx.cartItem.findMany({
          where: { userId },
          include: { product: true },
        });

        if (cartItems.length === 0) {
          throw ApiError.badRequest('El carrito esta vacio');
        }

        const faltantes = faltantesDeStock(cartItems);

        if (faltantes.length > 0) {
          throw ApiError.conflict('Stock insuficiente para algunos productos', faltantes);
        }

        const total = totalDeLineas(cartItems);

        // Lo cobrado debe coincidir con el carrito de ahora: si cambio despues de
        // iniciar el pago (precio o cantidades), no se entrega un pedido distinto.
        if (intent && intent.amount !== aCentavos(total)) {
          throw ApiError.conflict('El carrito cambio despues de iniciar el pago');
        }

        const order = await tx.order.create({
          data: {
            userId,
            total,
            estado: 'PAGADO',
            paymentRef: intent ? intent.id : null,
            items: {
              create: cartItems.map((item) => ({
                productId: item.productId,
                cantidad: item.cantidad,
                precioUnitario: item.product.precio,
              })),
            },
          },
          include: ORDER_INCLUDE,
        });

        const sortedItems = [...cartItems].sort((a, b) => a.productId - b.productId);

        for (const item of sortedItems) {
          const result = await tx.product.updateMany({
            where: { id: item.productId, stock: { gte: item.cantidad } },
            data: { stock: { decrement: item.cantidad } },
          });

          if (result.count === 0) {
            throw ApiError.conflict(
              'Otro cliente compro las ultimas unidades mientras pagabas. Revisa tu carrito e intenta de nuevo',
            );
          }
        }

        await clearCart(userId, tx);

        return order;
      },
      { timeout: 10000 }
    );
  } catch (err) {
    if (!intent) throw err;

    // Dos peticiones simultaneas con el mismo pago: la segunda choca con la restriccion
    // unica. El pago es legitimo y ya tiene pedido, asi que NO se reembolsa.
    if (err.code === 'P2002') {
      const existente = await prisma.order.findUnique({
        where: { paymentRef: intent.id },
        include: ORDER_INCLUDE,
      });
      if (existente && existente.userId === userId) return existente;
    }

    return reembolsarSinPedido(intent.id, err);
  }
};

export const getByUser = async (userId, { page = 1, limit = 10, estado }) => {
  const where = { userId };

  if (estado) {
    where.estado = estado;
  }

  const skip = (page - 1) * limit;

  const [data, total] = await Promise.all([
    prisma.order.findMany({
      where,
      include: ORDER_INCLUDE,
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
    }),
    prisma.order.count({ where }),
  ]);

  return {
    data,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};

export const getAll = async ({ page = 1, limit = 10, estado, userId }) => {
  const where = {};

  if (estado) {
    where.estado = estado;
  }

  if (userId) {
    where.userId = userId;
  }

  const skip = (page - 1) * limit;

  const [data, total] = await Promise.all([
    prisma.order.findMany({
      where,
      include: ADMIN_ORDER_INCLUDE,
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
    }),
    prisma.order.count({ where }),
  ]);

  return {
    data,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};

export const getStats = async () => {
  const [totalPedidos, porEstado, ingresos, totalProductos, totalUsuarios, sinStock] =
    await Promise.all([
      prisma.order.count(),
      prisma.order.groupBy({ by: ['estado'], _count: { _all: true } }),
      prisma.order.aggregate({ _sum: { total: true }, where: { estado: { not: 'CANCELADO' } } }),
      prisma.product.count(),
      prisma.user.count(),
      prisma.product.count({ where: { stock: 0 } }),
    ]);

  const estados = { PENDIENTE: 0, PAGADO: 0, ENVIADO: 0, CANCELADO: 0 };
  porEstado.forEach((fila) => {
    estados[fila.estado] = fila._count._all;
  });

  return {
    totalPedidos,
    pedidosPorEstado: estados,
    ingresosTotales: ingresos._sum.total ?? 0,
    totalProductos,
    totalUsuarios,
    productosSinStock: sinStock,
  };
};

export const getById = async (orderId, user) => {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      ...ORDER_INCLUDE,
      user: { select: { id: true, nombre: true, email: true } },
    },
  });

  if (!order) {
    throw ApiError.notFound('Pedido no encontrado');
  }

  if (user.rol !== 'ADMIN' && order.userId !== user.id) {
    throw ApiError.notFound('Pedido no encontrado');
  }

  return order;
};

export const cancel = async (orderId, user) => {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { items: true },
  });

  // Un cliente no debe poder distinguir un pedido ajeno de uno inexistente
  if (!order || (user.rol !== 'ADMIN' && order.userId !== user.id)) {
    throw ApiError.notFound('Pedido no encontrado');
  }

  if (!CANCELABLES.includes(order.estado)) {
    throw ApiError.conflict(`No se puede cancelar un pedido en estado ${order.estado}`, {
      actual: order.estado,
      cancelables: CANCELABLES,
    });
  }

  const cancelado = await prisma.$transaction(
    async (tx) => {
      // La guarda por estado evita cancelar dos veces (y devolver el stock dos veces)
      const result = await tx.order.updateMany({
        where: { id: orderId, estado: { in: CANCELABLES } },
        data: { estado: 'CANCELADO' },
      });

      if (result.count === 0) {
        throw ApiError.conflict('El pedido cambio de estado y ya no se puede cancelar');
      }

      const sortedItems = [...order.items].sort((a, b) => a.productId - b.productId);

      for (const item of sortedItems) {
        await tx.product.update({
          where: { id: item.productId },
          data: { stock: { increment: item.cantidad } },
        });
      }

      return tx.order.findUnique({ where: { id: orderId }, include: ORDER_INCLUDE });
    },
    { timeout: 10000 }
  );

  return reembolsarPedidoCancelado(order, cancelado);
};

// El estado ya esta cancelado y el stock devuelto; aqui se devuelve el dinero. Si Stripe
// falla no se deshace la cancelacion: se avisa para que se reembolse a mano.
const reembolsarPedidoCancelado = async (order, cancelado) => {
  if (!order.paymentRef) return cancelado;

  if (!stripeActivo()) {
    logger.warn(`Pedido ${order.id} cancelado con pago ${order.paymentRef} pero Stripe no esta configurado`);
    return { ...cancelado, reembolsoPendiente: true };
  }

  try {
    await refund(order.paymentRef, `cancelacion-${order.id}`);
    return cancelado;
  } catch (err) {
    logger.error(
      `REEMBOLSO PENDIENTE: pedido ${order.id} cancelado pero no se pudo devolver el pago ${order.paymentRef} (${err.message})`
    );
    return { ...cancelado, reembolsoPendiente: true };
  }
};

export const updateStatus = async (orderId, nuevoEstado) => {
  const order = await prisma.order.findUnique({ where: { id: orderId } });

  if (!order) {
    throw ApiError.notFound('Pedido no encontrado');
  }

  const permitidas = TRANSICIONES[order.estado];

  if (!permitidas.includes(nuevoEstado)) {
    throw ApiError.badRequest('Transicion de estado no permitida', {
      actual: order.estado,
      permitidas,
    });
  }

  return prisma.order.update({
    where: { id: orderId },
    data: { estado: nuevoEstado },
    include: ORDER_INCLUDE,
  });
};
