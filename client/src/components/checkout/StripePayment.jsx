import { useEffect, useState } from 'react';
import { loadStripe } from '@stripe/stripe-js';
import { Elements, PaymentElement, useStripe, useElements } from '@stripe/react-stripe-js';
import { createPaymentIntent } from '../../api/payments';
import Button from '../ui/Button';
import Spinner from '../ui/Spinner';

// loadStripe descarga Stripe.js: se hace una sola vez por clave, no en cada render
const stripes = new Map();
const getStripe = (clave) => {
  if (!stripes.has(clave)) stripes.set(clave, loadStripe(clave));
  return stripes.get(clave);
};

function FormularioDePago({ paymentIntentId, onPaid }) {
  const stripe = useStripe();
  const elements = useElements();
  const [error, setError] = useState('');
  const [pagando, setPagando] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!stripe || !elements) return;

    setError('');
    setPagando(true);

    try {
      // Los datos de la tarjeta van directamente a Stripe; este sitio nunca los ve
      const { error: errorDePago, paymentIntent } = await stripe.confirmPayment({
        elements,
        redirect: 'if_required',
      });

      if (errorDePago) {
        setError(errorDePago.message || 'No se pudo procesar el pago');
        return;
      }

      if (paymentIntent?.status === 'succeeded') {
        await onPaid(paymentIntentId);
        return;
      }

      setError('Tu pago sigue en proceso. No vuelvas a pagar: revisa tus pedidos en unos minutos');
    } finally {
      setPagando(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <PaymentElement />

      {error && (
        <div className="p-3 bg-red-100 text-red-700 rounded-lg text-sm" role="alert">
          {error}
        </div>
      )}

      <Button
        type="submit"
        loading={pagando}
        disabled={!stripe || pagando}
        className="w-full mt-2"
        size="lg"
      >
        Pagar ahora
      </Button>
    </form>
  );
}

/**
 * Pago con Stripe. Crea la intencion de pago en el servidor (que calcula el importe
 * a partir del carrito), muestra el formulario seguro de Stripe y, al cobrarse,
 * llama a onPaid con el id del pago para que el padre cree el pedido.
 */
export default function StripePayment({ publishableKey, onPaid }) {
  const [intencion, setIntencion] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let activo = true;

    createPaymentIntent()
      .then((res) => {
        if (activo) setIntencion(res.data);
      })
      .catch((err) => {
        if (activo) setError(err.message);
      });

    return () => {
      activo = false;
    };
  }, []);

  if (error) {
    return (
      <div className="p-3 bg-red-100 text-red-700 rounded-lg text-sm" role="alert">
        {error}
      </div>
    );
  }

  if (!intencion) {
    return (
      <div className="flex justify-center py-8" role="status" aria-label="Preparando el pago">
        <Spinner size="lg" />
      </div>
    );
  }

  return (
    <Elements
      stripe={getStripe(publishableKey)}
      options={{ clientSecret: intencion.clientSecret, locale: 'es' }}
    >
      <FormularioDePago paymentIntentId={intencion.paymentIntentId} onPaid={onPaid} />
    </Elements>
  );
}
