import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route, useParams } from 'react-router-dom';
import * as ordersApi from '../api/orders';
import * as paymentsApi from '../api/payments';
import CheckoutPage from './CheckoutPage';

vi.mock('../api/orders', () => ({ createOrder: vi.fn() }));
vi.mock('../api/payments', () => ({ getPaymentConfig: vi.fn() }));

const carrito = vi.hoisted(() => ({
  resetCart: vi.fn(),
  value: {
    items: [
      { id: 1, productId: 3, cantidad: 2, product: { id: 3, nombre: 'Camiseta', precio: '149.00' } },
    ],
    total: 298,
    loading: false,
  },
}));
const addToast = vi.hoisted(() => vi.fn());

vi.mock('../context/CartContext', () => ({
  useCart: () => ({ ...carrito.value, resetCart: carrito.resetCart }),
}));
vi.mock('../context/ToastContext', () => ({ useToast: () => ({ addToast }) }));

// El formulario real de Stripe se prueba aparte: aqui se sustituye por un doble
// que permite simular que el pago se cobro.
vi.mock('../components/checkout/StripePayment', () => ({
  default: ({ publishableKey, onPaid }) => (
    <div>
      <span>Stripe con {publishableKey}</span>
      <button type="button" onClick={() => onPaid('pi_cobrado123')}>
        Simular pago cobrado
      </button>
    </div>
  ),
}));

const Confirmacion = () => <p>Confirmado pedido {useParams().orderId}</p>;

const montar = () =>
  render(
    <MemoryRouter initialEntries={['/checkout']}>
      <Routes>
        <Route path="/checkout" element={<CheckoutPage />} />
        <Route path="/pedido-confirmado/:orderId" element={<Confirmacion />} />
      </Routes>
    </MemoryRouter>
  );

const CONFIG_STRIPE = { data: { provider: 'stripe', publishableKey: 'pk_test_123', currency: 'gtq' } };
const CONFIG_SIMULADO = { data: { provider: 'simulated', publishableKey: null, currency: 'gtq' } };

beforeEach(() => {
  ordersApi.createOrder.mockReset();
  paymentsApi.getPaymentConfig.mockReset();
  carrito.resetCart.mockReset();
  addToast.mockReset();
});

describe('CheckoutPage con pago simulado', () => {
  beforeEach(() => paymentsApi.getPaymentConfig.mockResolvedValue(CONFIG_SIMULADO));

  it('avisa que es una demostracion sin cobro real y muestra el formulario de tarjeta', async () => {
    montar();

    expect(await screen.findByLabelText('Titular de la tarjeta')).toBeInTheDocument();
    expect(screen.getByText(/pago es simulado/i)).toBeInTheDocument();
    expect(screen.queryByText(/Stripe con/)).not.toBeInTheDocument();
  });

  it('envia los datos de la tarjeta y lleva a la confirmacion', async () => {
    ordersApi.createOrder.mockResolvedValue({ data: { id: 55 } });
    montar();

    await userEvent.type(await screen.findByLabelText('Titular de la tarjeta'), 'Ana Cliente');
    await userEvent.type(screen.getByLabelText('Numero de tarjeta'), '4242424242424242');
    await userEvent.type(screen.getByLabelText('Expiracion'), '1240');
    await userEvent.type(screen.getByLabelText('CVV'), '123');
    await userEvent.click(screen.getByRole('button', { name: 'Pagar ahora' }));

    expect(ordersApi.createOrder).toHaveBeenCalledWith({
      payment: { titular: 'Ana Cliente', numeroTarjeta: '4242424242424242', expiracion: '12/40', cvv: '123' },
    });
    expect(await screen.findByText('Confirmado pedido 55')).toBeInTheDocument();
    expect(carrito.resetCart).toHaveBeenCalledTimes(1);
  });

  it('no llama a la API si la tarjeta es invalida', async () => {
    montar();

    await userEvent.click(await screen.findByRole('button', { name: 'Pagar ahora' }));

    expect(ordersApi.createOrder).not.toHaveBeenCalled();
    expect(screen.getByText('El numero de tarjeta debe tener 16 digitos')).toBeInTheDocument();
  });
});

describe('CheckoutPage con Stripe', () => {
  beforeEach(() => paymentsApi.getPaymentConfig.mockResolvedValue(CONFIG_STRIPE));

  it('muestra el pago de Stripe y NUNCA el formulario de tarjeta propio', async () => {
    montar();

    expect(await screen.findByText('Stripe con pk_test_123')).toBeInTheDocument();
    expect(screen.queryByLabelText('Numero de tarjeta')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('CVV')).not.toBeInTheDocument();
  });

  it('al cobrarse crea el pedido solo con el id del pago, sin datos de tarjeta', async () => {
    ordersApi.createOrder.mockResolvedValue({ data: { id: 56 } });
    montar();

    await userEvent.click(await screen.findByRole('button', { name: 'Simular pago cobrado' }));

    expect(ordersApi.createOrder).toHaveBeenCalledWith({ paymentIntentId: 'pi_cobrado123' });
    expect(await screen.findByText('Confirmado pedido 56')).toBeInTheDocument();
    expect(carrito.resetCart).toHaveBeenCalledTimes(1);
  });

  describe('si el pago se cobro pero el pedido no se pudo confirmar', () => {
    it('con un corte de red ofrece reintentar y oculta el pago para no cobrar dos veces', async () => {
      ordersApi.createOrder.mockRejectedValueOnce(new Error('Error de conexion con el servidor'));
      montar();

      await userEvent.click(await screen.findByRole('button', { name: 'Simular pago cobrado' }));

      expect(await screen.findByRole('button', { name: 'Reintentar confirmacion' })).toBeInTheDocument();
      expect(screen.getByText(/No vuelvas a pagar/i)).toBeInTheDocument();
      expect(screen.queryByText(/Stripe con/)).not.toBeInTheDocument();
      expect(carrito.resetCart).not.toHaveBeenCalled();
    });

    it('al reintentar usa el MISMO pago y termina en la confirmacion', async () => {
      ordersApi.createOrder
        .mockRejectedValueOnce(new Error('Error de conexion con el servidor'))
        .mockResolvedValueOnce({ data: { id: 57 } });
      montar();

      await userEvent.click(await screen.findByRole('button', { name: 'Simular pago cobrado' }));
      await userEvent.click(await screen.findByRole('button', { name: 'Reintentar confirmacion' }));

      expect(ordersApi.createOrder).toHaveBeenNthCalledWith(1, { paymentIntentId: 'pi_cobrado123' });
      expect(ordersApi.createOrder).toHaveBeenNthCalledWith(2, { paymentIntentId: 'pi_cobrado123' });
      expect(await screen.findByText('Confirmado pedido 57')).toBeInTheDocument();
    });

    it('un error 5xx tambien permite reintentar', async () => {
      ordersApi.createOrder.mockRejectedValueOnce(Object.assign(new Error('Error en el servidor'), { status: 500 }));
      montar();

      await userEvent.click(await screen.findByRole('button', { name: 'Simular pago cobrado' }));

      expect(await screen.findByRole('button', { name: 'Reintentar confirmacion' })).toBeInTheDocument();
    });

    it('un error 409 es definitivo (el servidor ya reembolso): muestra el mensaje y no ofrece reintentar', async () => {
      ordersApi.createOrder.mockRejectedValueOnce(
        Object.assign(new Error('Otro cliente compro las ultimas unidades. Tu pago fue reembolsado'), { status: 409 })
      );
      montar();

      await userEvent.click(await screen.findByRole('button', { name: 'Simular pago cobrado' }));

      expect(await screen.findByRole('alert')).toHaveTextContent(/Tu pago fue reembolsado/);
      expect(screen.queryByRole('button', { name: 'Reintentar confirmacion' })).not.toBeInTheDocument();
      expect(carrito.resetCart).not.toHaveBeenCalled();
    });
  });
});

describe('CheckoutPage cuando falla la configuracion de pago', () => {
  it('muestra el error y no ofrece ningun formulario de pago', async () => {
    paymentsApi.getPaymentConfig.mockRejectedValue(new Error('Error de conexion con el servidor'));
    montar();

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(/No se pudo cargar el metodo de pago/)
    );
    expect(screen.queryByLabelText('Numero de tarjeta')).not.toBeInTheDocument();
    expect(screen.queryByText(/Stripe con/)).not.toBeInTheDocument();
  });
});
