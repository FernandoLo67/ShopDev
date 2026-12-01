import { asyncHandler } from '../middlewares/asyncHandler.js';
import * as orderService from '../services/order.service.js';
import { success, created, paginated } from '../utils/response.js';

// paymentRef es el id del pago en Stripe: es dato interno de administracion
const sinReferencia = ({ paymentRef: _paymentRef, ...pedido }) => pedido;
const paraUsuario = (pedido, user) => (user.rol === 'ADMIN' ? pedido : sinReferencia(pedido));

export const create = asyncHandler(async (req, res) => {
  const { payment, paymentIntentId } = req.body;
  const order = await orderService.createFromCart(req.user.id, { payment, paymentIntentId });
  return created(res, paraUsuario(order, req.user));
});

export const list = asyncHandler(async (req, res) => {
  const { page, limit, estado } = req.query;
  const result = await orderService.getByUser(req.user.id, { page, limit, estado });
  return paginated(
    res,
    result.data.map((pedido) => paraUsuario(pedido, req.user)),
    result.pagination
  );
});

export const listAll = asyncHandler(async (req, res) => {
  const { page, limit, estado, userId } = req.query;
  const result = await orderService.getAll({ page, limit, estado, userId });
  return paginated(res, result.data, result.pagination);
});

export const stats = asyncHandler(async (req, res) => {
  const data = await orderService.getStats();
  return success(res, data);
});

export const getById = asyncHandler(async (req, res) => {
  const order = await orderService.getById(req.params.id, req.user);
  return success(res, paraUsuario(order, req.user));
});

export const cancel = asyncHandler(async (req, res) => {
  const order = await orderService.cancel(req.params.id, req.user);
  return success(res, paraUsuario(order, req.user));
});

export const updateStatus = asyncHandler(async (req, res) => {
  const order = await orderService.updateStatus(req.params.id, req.body.estado);
  return success(res, order);
});
