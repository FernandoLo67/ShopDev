import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import * as authApi from '../api/auth';
import ForgotPassword from './ForgotPassword';

vi.mock('../api/auth', () => ({
  forgotPassword: vi.fn(),
}));

const montar = () =>
  render(
    <MemoryRouter>
      <ForgotPassword />
    </MemoryRouter>
  );

const enviar = async (email) => {
  if (email) await userEvent.type(screen.getByLabelText('Email'), email);
  await userEvent.click(screen.getByRole('button', { name: 'Enviar enlace' }));
};

beforeEach(() => {
  authApi.forgotPassword.mockReset();
});

describe('ForgotPassword', () => {
  it('exige el email', async () => {
    montar();

    await enviar();

    expect(screen.getByText('El email es obligatorio')).toBeInTheDocument();
    expect(authApi.forgotPassword).not.toHaveBeenCalled();
  });

  it('rechaza un email mal formado sin llamar a la API', async () => {
    montar();

    await enviar('esto-no-es-un-email');

    expect(screen.getByText('Email no valido')).toBeInTheDocument();
    expect(authApi.forgotPassword).not.toHaveBeenCalled();
  });

  it('confirma el envio sin afirmar que la cuenta existe', async () => {
    authApi.forgotPassword.mockResolvedValue({});
    montar();

    await enviar('ana@test.com');

    expect(authApi.forgotPassword).toHaveBeenCalledWith('ana@test.com');
    expect(await screen.findByText('Revisa tu correo')).toBeInTheDocument();
    // El texto es condicional ("Si ... esta registrado") para no revelar quien tiene cuenta
    expect(screen.getByRole('status')).toHaveTextContent(/si ana@test\.com esta registrado/i);
  });

  it('muestra el error cuando falla la peticion', async () => {
    authApi.forgotPassword.mockRejectedValue(new Error('Error de conexion con el servidor'));
    montar();

    await enviar('ana@test.com');

    expect(await screen.findByRole('alert')).toHaveTextContent('Error de conexion');
    expect(screen.queryByText('Revisa tu correo')).not.toBeInTheDocument();
  });
});
