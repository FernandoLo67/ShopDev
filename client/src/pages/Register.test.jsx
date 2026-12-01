import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import Register from './Register';

const registrar = vi.hoisted(() => vi.fn());
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ register: registrar }),
}));

const montar = () =>
  render(
    <MemoryRouter>
      <Register />
    </MemoryRouter>
  );

const completar = async (password, confirmacion = password) => {
  await userEvent.type(screen.getByLabelText('Nombre'), 'Ana');
  await userEvent.type(screen.getByLabelText('Email'), 'ana@test.com');
  await userEvent.type(screen.getByLabelText('Contrasena', { exact: true }), password);
  await userEvent.type(screen.getByLabelText('Confirmar contrasena'), confirmacion);
  await userEvent.click(screen.getByRole('button', { name: 'Registrarse' }));
};

beforeEach(() => {
  registrar.mockReset();
  registrar.mockResolvedValue({});
});

describe('Register', () => {
  // Regresion: el cliente aceptaba 6 caracteres pero el servidor exige 8, asi que
  // quien usaba 6 o 7 veia un error del servidor en lugar de un aviso en el campo.
  it.each([
    ['1234567', 7],
    ['abc123', 6],
  ])('rechaza en el cliente una contrasena de %s (%i caracteres)', async (password) => {
    montar();

    await completar(password);

    expect(screen.getByText('Minimo 8 caracteres')).toBeInTheDocument();
    expect(registrar).not.toHaveBeenCalled();
  });

  it('acepta una contrasena de 8 caracteres', async () => {
    montar();

    await completar('12345678');

    expect(registrar).toHaveBeenCalledWith('Ana', 'ana@test.com', '12345678');
  });

  it('exige que las dos contrasenas coincidan', async () => {
    montar();

    await completar('12345678', '87654321');

    expect(screen.getByText('Las contrasenas no coinciden')).toBeInTheDocument();
    expect(registrar).not.toHaveBeenCalled();
  });
});
