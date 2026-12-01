import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import * as authApi from '../api/auth';
import ResetPassword from './ResetPassword';

vi.mock('../api/auth', () => ({
  resetPassword: vi.fn(),
}));

const TOKEN = 'a'.repeat(64);

// Pantalla de destino que expone el mensaje recibido por location.state
const LoginFalso = () => <p>Login: {useLocation().state?.message}</p>;

const montar = (url = `/reset-password?token=${TOKEN}`) =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/recuperar-password" element={<p>Pantalla de recuperar</p>} />
        <Route path="/login" element={<LoginFalso />} />
      </Routes>
    </MemoryRouter>
  );

const escribir = async (password, confirmar) => {
  await userEvent.type(screen.getByLabelText('Contrasena nueva'), password);
  await userEvent.type(screen.getByLabelText('Repite la contrasena'), confirmar);
  await userEvent.click(screen.getByRole('button', { name: 'Guardar contrasena' }));
};

beforeEach(() => {
  authApi.resetPassword.mockReset();
});

describe('ResetPassword', () => {
  it('sin token en la URL ofrece pedir un enlace nuevo', () => {
    montar('/reset-password');

    expect(screen.getByText('Enlace no valido')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Pedir un enlace nuevo' })).toHaveAttribute(
      'href',
      '/recuperar-password'
    );
  });

  it('no llama a la API si la contrasena es corta', async () => {
    montar();

    await escribir('corta', 'corta');

    expect(screen.getByText('Minimo 8 caracteres')).toBeInTheDocument();
    expect(authApi.resetPassword).not.toHaveBeenCalled();
  });

  it('no llama a la API si las contrasenas no coinciden', async () => {
    montar();

    await escribir('NuevaClave789', 'OtraClave789');

    expect(screen.getByText('Las contrasenas no coinciden')).toBeInTheDocument();
    expect(authApi.resetPassword).not.toHaveBeenCalled();
  });

  it('envia el token de la URL con la contrasena y lleva al login con un aviso', async () => {
    authApi.resetPassword.mockResolvedValue({});
    montar();

    await escribir('NuevaClave789', 'NuevaClave789');

    expect(authApi.resetPassword).toHaveBeenCalledWith(TOKEN, 'NuevaClave789');
    expect(await screen.findByText(/Contrasena actualizada/)).toBeInTheDocument();
  });

  it('muestra el error del servidor y deja pedir otro enlace', async () => {
    authApi.resetPassword.mockRejectedValue(
      new Error('El enlace de recuperacion no es valido o ya expiro')
    );
    montar();

    await escribir('NuevaClave789', 'NuevaClave789');

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('no es valido o ya expiro')
    );
    expect(screen.getByRole('link', { name: 'Pedir un enlace nuevo' })).toBeInTheDocument();
  });
});
