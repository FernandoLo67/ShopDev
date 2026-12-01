import { Prisma } from '@prisma/client';

// Funciones puras sobre las lineas del carrito (cartItem con su product incluido),
// compartidas por la creacion de pedidos y la de pagos.

export const totalDeLineas = (items) =>
  items.reduce(
    (acc, item) => acc.add(new Prisma.Decimal(item.product.precio).mul(item.cantidad)),
    new Prisma.Decimal(0)
  );

// Stripe trabaja en la unidad minima de la moneda: centavos de quetzal
export const aCentavos = (decimal) =>
  new Prisma.Decimal(decimal).mul(100).toDecimalPlaces(0, Prisma.Decimal.ROUND_HALF_UP).toNumber();

export const faltantesDeStock = (items) =>
  items
    .filter((item) => item.cantidad > item.product.stock)
    .map((item) => ({
      productId: item.productId,
      nombre: item.product.nombre,
      solicitado: item.cantidad,
      disponible: item.product.stock,
    }));
