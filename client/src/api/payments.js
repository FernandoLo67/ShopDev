import api from './axios';

// Indica si el checkout usa Stripe (con su clave publica) o el pago simulado
export const getPaymentConfig = async () => {
  const { data } = await api.get('/payments/config');
  return data;
};

// El servidor calcula el importe a partir del carrito; el cliente no lo envia
export const createPaymentIntent = async () => {
  const { data } = await api.post('/payments/intent');
  return data;
};
