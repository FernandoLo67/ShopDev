import { asyncHandler } from '../middlewares/asyncHandler.js';
import * as paymentService from '../services/payment.service.js';
import { success } from '../utils/response.js';

export const config = asyncHandler(async (_req, res) => {
  return success(res, paymentService.getConfig());
});

export const createIntent = asyncHandler(async (req, res) => {
  const data = await paymentService.createIntent(req.user.id);
  return success(res, data);
});
