import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import Profile from './Profile';

const auth = vi.hoisted(() => ({
  user: { id: 1, nombre: 'Ana', email: 'ana@test.com', rol: 'CLIENTE', createdAt: '2026-01-01T00:00:00.000Z' },
  updateProfile: vi.fn(),
}));
const addToast = vi.hoisted(() => vi.fn());

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: auth.user,
    loading: false,
    logout: vi.fn(),
    updateProfile: auth.updateProfile,
  }),
}));
vi.mock('../context/ToastContext', () => ({ useToast: () => ({ addToast }) }));

const montar = () =>
  render(
    <MemoryRouter>
      <Profile />
    </MemoryRouter>
  );

beforeEach(() => {
  auth.updateProfile.mockReset();
  auth.updateProfile.mockResolvedValue(auth.user);
});

describe('Profile - editar datos', () => {
  it('deshabilita guardar mientras no haya cambios', () => {
    montar();

    expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled();
  });

  it('cambiar solo el nombre no pide contrasena y envia solo el nombre', async () => {
    montar();

    const campo = screen.getByLabelText('Nombre');
    await userEvent.clear(campo);
    await userEvent.type(campo, 'Ana Maria');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect(screen.queryByLabelText('Contrasena actual', { selector: '#perfil-password-email' })).toBeNull();
    expect(auth.updateProfile).toHaveBeenCalledWith({ nombre: 'Ana Maria' });
  });

  it('cambiar el email revela el campo de contrasena actual y lo exige', async () => {
    montar();

    const email = screen.getByLabelText('Email');
    await userEvent.clear(email);
    await userEvent.type(email, 'nuevo@test.com');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect(screen.getByText(/contrasena actual para cambiar el email/i)).toBeInTheDocument();
    expect(auth.updateProfile).not.toHaveBeenCalled();
  });

  it('envia el email nuevo junto con la contrasena actual', async () => {
    montar();

    const email = screen.getByLabelText('Email');
    await userEvent.clear(email);
    await userEvent.type(email, 'nuevo@test.com');
    await userEvent.type(document.querySelector('#perfil-password-email'), 'Password123');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect(auth.updateProfile).toHaveBeenCalledWith({
      email: 'nuevo@test.com',
      currentPassword: 'Password123',
    });
  });

  it('muestra el error del servidor en un aviso', async () => {
    auth.updateProfile.mockRejectedValue(new Error('La contrasena actual no es correcta'));
    montar();

    const email = screen.getByLabelText('Email');
    await userEvent.clear(email);
    await userEvent.type(email, 'nuevo@test.com');
    await userEvent.type(document.querySelector('#perfil-password-email'), 'mala');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect(addToast).toHaveBeenCalledWith('La contrasena actual no es correcta', 'error');
  });
});

describe('Profile - cambiar contrasena', () => {
  const rellenar = async (actual, nueva, repetir) => {
    await userEvent.type(document.querySelector('#perfil-password-actual'), actual);
    await userEvent.type(document.querySelector('#perfil-password-nueva'), nueva);
    await userEvent.type(document.querySelector('#perfil-password-confirmar'), repetir);
    await userEvent.click(screen.getByRole('button', { name: 'Cambiar contrasena' }));
  };

  it('valida longitud y coincidencia antes de llamar a la API', async () => {
    montar();

    await rellenar('Password123', 'corta', 'distinta');

    expect(screen.getByText('Minimo 8 caracteres')).toBeInTheDocument();
    expect(screen.getByText('Las contrasenas no coinciden')).toBeInTheDocument();
    expect(auth.updateProfile).not.toHaveBeenCalled();
  });

  it('envia la contrasena actual y la nueva, y limpia el formulario', async () => {
    montar();

    await rellenar('Password123', 'NuevaClave789', 'NuevaClave789');

    expect(auth.updateProfile).toHaveBeenCalledWith({
      currentPassword: 'Password123',
      newPassword: 'NuevaClave789',
    });
    expect(document.querySelector('#perfil-password-nueva')).toHaveValue('');
  });
});
