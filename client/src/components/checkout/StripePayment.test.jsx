import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import * as paymentsApi from '../../api/payments';
import StripePayment from './StripePayment';

vi.mock('../../api/payments', () => ({ createPaymentIntent: vi.fn() }));

// Stripe.js y sus componentes se simulan: ningun test carga scripts de terceros
const stripe = vi.hoisted(() => ({
  confirmPayment: vi.fn(),
  loadStripe: vi.fn(),
  elementsOptions: { actual: null },
}));

vi.mock('@stripe/stripe-js', () => ({ loadStripe: stripe.loadStripe }));
vi.mock('@stripe/react-stripe-js', () => ({
  Elements: ({ children, options }) => {
    stripe.elementsOptions.actual = options;
    return <div data-testid="elements">{children}</div>;
  },
  PaymentElement: () => <div data-testid="payment-element" />,
  useStripe: () => ({ confirmPayment: stripe.confirmPayment }),
  useElements: () => ({ id: 'elements-mock' }),
}));

const INTENCION = { clientSecret: 'pi_abc_secret_xyz', paymentIntentId: 'pi_abc123456', amount: 56700 };

let contador = 0;
// loadStripe se cachea por clave: cada test usa una distinta para no depender del orden
const montar = (onPaid = vi.fn()) => {
  contador += 1;
  render(<StripePayment publishableKey={`pk_test_clave_${contador}`} onPaid={onPaid} />);
  return onPaid;
};

beforeEach(() => {
  stripe.confirmPayment.mockReset();
  stripe.loadStripe.mockReset();
  stripe.loadStripe.mockResolvedValue({ mock: 'stripe' });
  paymentsApi.createPaymentIntent.mockReset();
  paymentsApi.createPaymentIntent.mockResolvedValue({ data: INTENCION });
});

const pagar = () => userEvent.click(screen.getByRole('button', { name: 'Pagar ahora' }));

describe('StripePayment', () => {
  it('pide la intencion al servidor y muestra el formulario seguro de Stripe', async () => {
    montar();

    expect(screen.getByRole('status', { name: 'Preparando el pago' })).toBeInTheDocument();
    expect(await screen.findByTestId('payment-element')).toBeInTheDocument();
    expect(paymentsApi.createPaymentIntent).toHaveBeenCalledTimes(1);
    expect(stripe.elementsOptions.actual).toEqual({ clientSecret: INTENCION.clientSecret, locale: 'es' });
  });

  it('muestra el error si no se pudo crear la intencion', async () => {
    paymentsApi.createPaymentIntent.mockRejectedValue(new Error('No se pudo iniciar el pago'));
    montar();

    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo iniciar el pago');
    expect(screen.queryByTestId('payment-element')).not.toBeInTheDocument();
  });

  it('carga Stripe.js una sola vez por clave aunque el componente se monte varias veces', async () => {
    const clave = 'pk_test_clave_compartida';
    const { unmount } = render(<StripePayment publishableKey={clave} onPaid={vi.fn()} />);
    await screen.findByTestId('payment-element');
    unmount();
    render(<StripePayment publishableKey={clave} onPaid={vi.fn()} />);
    await screen.findByTestId('payment-element');

    expect(stripe.loadStripe).toHaveBeenCalledTimes(1);
    expect(stripe.loadStripe).toHaveBeenCalledWith(clave);
  });

  it('confirma el pago sin redirigir y entrega el id del pago al cobrarse', async () => {
    stripe.confirmPayment.mockResolvedValue({ paymentIntent: { status: 'succeeded' } });
    const onPaid = montar();
    await screen.findByTestId('payment-element');

    await pagar();

    expect(stripe.confirmPayment).toHaveBeenCalledWith({
      elements: { id: 'elements-mock' },
      redirect: 'if_required',
    });
    await waitFor(() => expect(onPaid).toHaveBeenCalledWith('pi_abc123456'));
  });

  it('si Stripe rechaza la tarjeta muestra su mensaje y no crea el pedido', async () => {
    stripe.confirmPayment.mockResolvedValue({ error: { message: 'Tu tarjeta fue rechazada' } });
    const onPaid = montar();
    await screen.findByTestId('payment-element');

    await pagar();

    expect(await screen.findByRole('alert')).toHaveTextContent('Tu tarjeta fue rechazada');
    expect(onPaid).not.toHaveBeenCalled();
  });

  it('si el pago queda en proceso avisa que no se vuelva a pagar y no crea el pedido', async () => {
    stripe.confirmPayment.mockResolvedValue({ paymentIntent: { status: 'processing' } });
    const onPaid = montar();
    await screen.findByTestId('payment-element');

    await pagar();

    expect(await screen.findByRole('alert')).toHaveTextContent(/no vuelvas a pagar/i);
    expect(onPaid).not.toHaveBeenCalled();
  });

  it('el boton se deshabilita mientras se procesa para evitar un doble cobro', async () => {
    let terminar;
    stripe.confirmPayment.mockReturnValue(new Promise((resolve) => (terminar = resolve)));
    montar();
    await screen.findByTestId('payment-element');

    await pagar();

    // Mientras carga, el boton incluye un icono de carga en su nombre accesible
    expect(screen.getByRole('button', { name: /Pagar ahora/ })).toBeDisabled();
    terminar({ error: { message: 'x' } });
    await waitFor(() => expect(screen.getByRole('button', { name: /Pagar ahora/ })).toBeEnabled());
  });
});
