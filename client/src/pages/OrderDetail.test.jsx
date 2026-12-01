import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import * as ordersApi from '../api/orders';
import OrderDetail from './OrderDetail';

vi.mock('../api/orders', () => ({
  getOrderById: vi.fn(),
  cancelOrder: vi.fn(),
}));

const addToast = vi.hoisted(() => vi.fn());
vi.mock('../context/ToastContext', () => ({
  useToast: () => ({ addToast }),
}));

const pedido = (estado) => ({
  id: 7,
  estado,
  total: '39.98',
  createdAt: '2026-11-01T10:00:00.000Z',
  items: [
    {
      id: 1,
      cantidad: 2,
      precioUnitario: '19.99',
      product: { id: 3, nombre: 'Camiseta', imagenUrl: null },
    },
  ],
});

const montar = () =>
  render(
    <MemoryRouter initialEntries={['/mis-pedidos/7']}>
      <Routes>
        <Route path="/mis-pedidos/:id" element={<OrderDetail />} />
      </Routes>
    </MemoryRouter>
  );

beforeEach(() => {
  ordersApi.getOrderById.mockReset();
  ordersApi.cancelOrder.mockReset();
});

describe('OrderDetail - cancelar pedido', () => {
  it.each(['PENDIENTE', 'PAGADO'])('ofrece cancelar un pedido %s', async (estado) => {
    ordersApi.getOrderById.mockResolvedValue({ data: pedido(estado) });
    montar();

    expect(await screen.findByRole('button', { name: 'Cancelar pedido' })).toBeInTheDocument();
  });

  it.each(['ENVIADO', 'CANCELADO'])('no ofrece cancelar un pedido %s', async (estado) => {
    ordersApi.getOrderById.mockResolvedValue({ data: pedido(estado) });
    montar();

    await screen.findByText('Pedido #7');
    expect(screen.queryByRole('button', { name: 'Cancelar pedido' })).not.toBeInTheDocument();
  });

  it('pide confirmacion y no cancela hasta confirmar', async () => {
    ordersApi.getOrderById.mockResolvedValue({ data: pedido('PAGADO') });
    montar();

    await userEvent.click(await screen.findByRole('button', { name: 'Cancelar pedido' }));

    expect(screen.getByRole('dialog', { name: 'Cancelar pedido #7' })).toBeInTheDocument();
    expect(ordersApi.cancelOrder).not.toHaveBeenCalled();
  });

  it('al confirmar cancela por API y muestra el pedido como cancelado', async () => {
    ordersApi.getOrderById.mockResolvedValue({ data: pedido('PAGADO') });
    ordersApi.cancelOrder.mockResolvedValue({ data: pedido('CANCELADO') });
    montar();

    await userEvent.click(await screen.findByRole('button', { name: 'Cancelar pedido' }));
    const dialogo = screen.getByRole('dialog');
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Cancelar pedido' }));

    expect(ordersApi.cancelOrder).toHaveBeenCalledWith(7);
    expect(await screen.findByText('Este pedido fue cancelado.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(addToast).toHaveBeenCalledWith(expect.stringMatching(/cancelado/i), 'success');
  });

  it('si el servidor rechaza la cancelacion avisa y deja el pedido como estaba', async () => {
    ordersApi.getOrderById.mockResolvedValue({ data: pedido('PAGADO') });
    ordersApi.cancelOrder.mockRejectedValue(new Error('No se puede cancelar un pedido en estado ENVIADO'));
    montar();

    await userEvent.click(await screen.findByRole('button', { name: 'Cancelar pedido' }));
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancelar pedido' })
    );

    expect(addToast).toHaveBeenCalledWith(
      'No se puede cancelar un pedido en estado ENVIADO',
      'error'
    );
    expect(screen.queryByText('Este pedido fue cancelado.')).not.toBeInTheDocument();
  });
});
