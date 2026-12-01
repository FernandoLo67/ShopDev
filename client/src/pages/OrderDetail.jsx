import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { getOrderById, cancelOrder } from '../api/orders';
import { useToast } from '../context/ToastContext';
import { formatPrice } from '../utils/formatPrice';
import { resolveImageUrl } from '../utils/imageUrl';
import OrderStatusBadge from '../components/ui/OrderStatusBadge';
import Skeleton, { ListSkeleton } from '../components/ui/Skeleton';
import EmptyState from '../components/ui/EmptyState';
import Button from '../components/ui/Button';
import ConfirmDialog from '../components/ui/ConfirmDialog';

// Solo se puede cancelar mientras el pedido no haya salido del almacen
const CANCELABLES = ['PENDIENTE', 'PAGADO'];

export default function OrderDetail() {
  const { id } = useParams();
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [confirmando, setConfirmando] = useState(false);
  const [cancelando, setCancelando] = useState(false);
  const { addToast } = useToast();

  useEffect(() => {
    const fetchOrder = async () => {
      try {
        setLoading(true);
        const res = await getOrderById(id);
        setOrder(res.data);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };
    fetchOrder();
  }, [id]);

  const handleCancelar = async () => {
    try {
      setCancelando(true);
      const res = await cancelOrder(order.id);
      setOrder((previo) => ({ ...previo, ...res.data }));
      setConfirmando(false);
      if (res.data.reembolsoPendiente) {
        addToast('Pedido cancelado, pero tu reembolso quedo pendiente. Contacta a soporte', 'warning', 8000);
      } else {
        addToast('Pedido cancelado. Los productos volvieron al inventario', 'success');
      }
    } catch (err) {
      setConfirmando(false);
      addToast(err.message, 'error');
    } finally {
      setCancelando(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-8">
        <Skeleton className="h-9 w-48 mb-2" />
        <Skeleton className="h-4 w-56 mb-8" />
        <ListSkeleton count={3} />
      </div>
    );
  }

  if (error) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-12">
        <EmptyState
          icon="alert"
          title="No pudimos cargar el pedido"
          description={error}
          action={
            <Link to="/mis-pedidos">
              <Button variant="outline">Volver a mis pedidos</Button>
            </Link>
          }
        />
      </div>
    );
  }

  if (!order) return null;

  return (
    <div className="max-w-4xl mx-auto px-4 py-8">
      {/* Encabezado */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-8">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">
            Pedido #{order.id}
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            {new Date(order.createdAt).toLocaleDateString('es-ES', {
              year: 'numeric',
              month: 'long',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            })}
          </p>
        </div>
        <OrderStatusBadge status={order.estado} />
      </div>

      {/* Items del pedido */}
      <div className="bg-white rounded-lg shadow-sm border overflow-hidden mb-6">
        <div className="p-4 border-b border-gray-200">
          <h2 className="font-semibold text-gray-900">Productos</h2>
        </div>
        <div className="divide-y divide-gray-100">
          {order.items?.map((item, idx) => (
            <div
              key={item.id || idx}
              className="flex items-center gap-4 p-4"
            >
              {/* Imagen */}
              {(item.producto?.imagenUrl || item.product?.imagenUrl) ? (
                <img
                  src={resolveImageUrl(item.producto?.imagenUrl || item.product?.imagenUrl)}
                  alt={item.producto?.nombre || item.product?.nombre}
                  className="w-16 h-16 object-cover rounded-lg flex-shrink-0"
                />
              ) : (
                <div className="w-16 h-16 bg-gray-200 rounded-lg flex items-center justify-center flex-shrink-0">
                  <span className="text-gray-400 text-xs">Sin imagen</span>
                </div>
              )}

              {/* Info */}
              <div className="flex-1 min-w-0">
                <p className="font-medium text-gray-900 truncate">
                  {item.producto?.nombre || item.product?.nombre || 'Producto'}
                </p>
                <p className="text-sm text-gray-500">
                  {item.cantidad} x {formatPrice(item.precioUnitario)}
                </p>
              </div>

              {/* Subtotal */}
              <p className="font-semibold text-gray-900 flex-shrink-0">
                {formatPrice(item.precioUnitario * item.cantidad)}
              </p>
            </div>
          ))}
        </div>

        {/* Total */}
        <div className="p-4 border-t border-gray-200 bg-gray-50">
          <div className="flex justify-between items-center">
            <span className="text-lg font-bold text-gray-900">Total</span>
            <span className="text-lg font-bold text-brand-600">
              {formatPrice(order.total)}
            </span>
          </div>
        </div>
      </div>

      {order.estado === 'CANCELADO' && (
        <p className="mb-6 p-3 bg-red-50 text-red-700 rounded-lg text-sm" role="status">
          Este pedido fue cancelado.
        </p>
      )}

      {CANCELABLES.includes(order.estado) && (
        <div className="mb-6">
          <Button
            variant="outline"
            onClick={() => setConfirmando(true)}
            className="text-red-600 border-red-200 hover:bg-red-50"
          >
            Cancelar pedido
          </Button>
        </div>
      )}

      <ConfirmDialog
        isOpen={confirmando}
        onClose={() => setConfirmando(false)}
        onConfirm={handleCancelar}
        title={`Cancelar pedido #${order.id}`}
        message="Se cancelara el pedido. Esta accion no se puede deshacer."
        confirmLabel="Cancelar pedido"
        loading={cancelando}
      />

      {/* Boton volver */}
      <Link to="/mis-pedidos">
        <Button variant="outline">
          <svg
            className="w-4 h-4 mr-2"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M15 19l-7-7 7-7"
            />
          </svg>
          Volver a mis pedidos
        </Button>
      </Link>
    </div>
  );
}
