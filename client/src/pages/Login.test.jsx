import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import Login from './Login';

const login = vi.hoisted(() => vi.fn());
const addToast = vi.hoisted(() => vi.fn());
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ login }) }));
vi.mock('../context/ToastContext', () => ({ useToast: () => ({ addToast }) }));

const montar = (estado) =>
  render(
    <MemoryRouter initialEntries={[{ pathname: '/login', state: estado }]}>
      <Login />
    </MemoryRouter>
  );

const enviar = async (email, password) => {
  if (email) await userEvent.type(screen.getByLabelText('Email'), email);
  if (password) await userEvent.type(screen.getByLabelText('Contrasena'), password);
  await userEvent.click(screen.getByRole('button', { name: 'Iniciar sesion' }));
};

beforeEach(() => {
  login.mockReset();
  login.mockResolvedValue({ id: 1 });
});

describe('Login', () => {
  it('exige email y contrasena', async () => {
    montar();

    await enviar();

    expect(screen.getByText('El email es obligatorio')).toBeInTheDocument();
    expect(screen.getByText('La contrasena es obligatoria')).toBeInTheDocument();
    expect(login).not.toHaveBeenCalled();
  });

  // Regresion: el login pedia un minimo de 6 caracteres mientras el registro (y el
  // servidor) exigen 8. La longitud no se valida al entrar: lo decide el servidor.
  it('no impone un minimo de longitud: deja que el servidor decida', async () => {
    montar();

    await enviar('ana@test.com', '123');

    expect(login).toHaveBeenCalledWith('ana@test.com', '123');
    expect(screen.queryByText(/Minimo/)).not.toBeInTheDocument();
  });

  it('muestra el error del servidor cuando las credenciales no valen', async () => {
    login.mockRejectedValue(new Error('Credenciales invalidas'));
    montar();

    await enviar('ana@test.com', 'cualquiera');

    expect(await screen.findByText('Credenciales invalidas')).toBeInTheDocument();
  });

  it('muestra en verde el aviso de exito, por ejemplo tras registrarse', () => {
    montar({ message: 'Registro exitoso. Inicia sesion.' });

    expect(screen.getByRole('status')).toHaveClass('bg-green-100');
  });

  it('muestra en ambar el aviso de sesion expirada', () => {
    montar({ message: 'Tu sesion expiro', tone: 'warning' });

    expect(screen.getByRole('status')).toHaveClass('bg-yellow-100');
    expect(screen.getByRole('status')).not.toHaveClass('bg-green-100');
  });
});
