const NUMERO = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

// Moneda de la tienda: quetzal guatemalteco (GTQ). El simbolo se antepone a mano
// para no depender de los datos de idioma de cada navegador o version de Node.
export const formatPrice = (value) => `Q${NUMERO.format(Number(value))}`;
