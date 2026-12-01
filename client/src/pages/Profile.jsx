import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import Skeleton from '../components/ui/Skeleton';
import Button from '../components/ui/Button';
import Input from '../components/ui/Input';

const MIN_PASSWORD = 8;

function DatosForm({ user, updateProfile, addToast }) {
  const [form, setForm] = useState({
    nombre: user.nombre,
    email: user.email,
    currentPassword: '',
  });
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);

  const cambiaEmail = form.email.trim().toLowerCase() !== user.email;
  const cambiaNombre = form.nombre.trim() !== user.nombre;

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
    if (errors[e.target.name]) setErrors({ ...errors, [e.target.name]: '' });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    const errs = {};
    if (!form.nombre.trim()) errs.nombre = 'El nombre es obligatorio';
    if (!/\S+@\S+\.\S+/.test(form.email)) errs.email = 'Email no valido';
    if (cambiaEmail && !form.currentPassword) {
      errs.currentPassword = 'Escribe tu contrasena actual para cambiar el email';
    }
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;

    const cambios = {};
    if (cambiaNombre) cambios.nombre = form.nombre.trim();
    if (cambiaEmail) {
      cambios.email = form.email.trim();
      cambios.currentPassword = form.currentPassword;
    }

    try {
      setLoading(true);
      await updateProfile(cambios);
      setForm((previo) => ({ ...previo, currentPassword: '' }));
      addToast('Datos actualizados', 'success');
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      <h2 className="text-lg font-semibold text-gray-900">Editar datos</h2>
      <Input
        label="Nombre"
        id="perfil-nombre"
        name="nombre"
        value={form.nombre}
        onChange={handleChange}
        error={errors.nombre}
        autoComplete="name"
      />
      <Input
        label="Email"
        id="perfil-email"
        name="email"
        type="email"
        value={form.email}
        onChange={handleChange}
        error={errors.email}
        autoComplete="email"
      />
      {cambiaEmail && (
        <Input
          label="Contrasena actual"
          id="perfil-password-email"
          name="currentPassword"
          type="password"
          value={form.currentPassword}
          onChange={handleChange}
          error={errors.currentPassword}
          autoComplete="current-password"
        />
      )}
      <Button type="submit" loading={loading} disabled={!cambiaNombre && !cambiaEmail}>
        Guardar cambios
      </Button>
    </form>
  );
}

function PasswordForm({ updateProfile, addToast }) {
  const vacio = { currentPassword: '', newPassword: '', confirmar: '' };
  const [form, setForm] = useState(vacio);
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
    if (errors[e.target.name]) setErrors({ ...errors, [e.target.name]: '' });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    const errs = {};
    if (!form.currentPassword) errs.currentPassword = 'Escribe tu contrasena actual';
    if (form.newPassword.length < MIN_PASSWORD) {
      errs.newPassword = `Minimo ${MIN_PASSWORD} caracteres`;
    }
    if (form.confirmar !== form.newPassword) errs.confirmar = 'Las contrasenas no coinciden';
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;

    try {
      setLoading(true);
      await updateProfile({
        currentPassword: form.currentPassword,
        newPassword: form.newPassword,
      });
      setForm(vacio);
      addToast('Contrasena actualizada. Se cerro tu sesion en otros dispositivos', 'success');
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      <h2 className="text-lg font-semibold text-gray-900">Cambiar contrasena</h2>
      <Input
        label="Contrasena actual"
        id="perfil-password-actual"
        name="currentPassword"
        type="password"
        value={form.currentPassword}
        onChange={handleChange}
        error={errors.currentPassword}
        autoComplete="current-password"
      />
      <Input
        label="Contrasena nueva"
        id="perfil-password-nueva"
        name="newPassword"
        type="password"
        value={form.newPassword}
        onChange={handleChange}
        error={errors.newPassword}
        autoComplete="new-password"
      />
      <Input
        label="Repite la contrasena nueva"
        id="perfil-password-confirmar"
        name="confirmar"
        type="password"
        value={form.confirmar}
        onChange={handleChange}
        error={errors.confirmar}
        autoComplete="new-password"
      />
      <Button type="submit" loading={loading}>
        Cambiar contrasena
      </Button>
    </form>
  );
}

export default function Profile() {
  const { user, loading, logout, updateProfile } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  if (loading) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-8">
        <Skeleton className="h-9 w-40 mb-8" />
        <div className="bg-white rounded-lg shadow-sm border p-6 space-y-5">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="space-y-2">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-5 w-56" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (!user) return null;

  const campos = [
    { label: 'Nombre', value: user.nombre },
    { label: 'Correo electronico', value: user.email },
    {
      label: 'Tipo de cuenta',
      value: user.rol === 'ADMIN' ? 'Administrador' : 'Cliente',
    },
    {
      label: 'Miembro desde',
      value: user.createdAt
        ? new Date(user.createdAt).toLocaleDateString('es-ES', {
            year: 'numeric',
            month: 'long',
            day: 'numeric',
          })
        : 'No disponible',
    },
  ];

  return (
    <div className="max-w-2xl mx-auto px-4 py-8">
      <h1 className="text-3xl font-bold text-gray-900 mb-8">Mi perfil</h1>

      <div className="bg-white rounded-lg shadow-sm border overflow-hidden">
        <div className="flex items-center gap-4 p-6 border-b border-gray-200">
          <div className="w-14 h-14 rounded-full bg-brand-100 text-brand-700 flex items-center justify-center text-xl font-bold flex-shrink-0">
            {user.nombre?.charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0">
            <p className="text-lg font-semibold text-gray-900 truncate">{user.nombre}</p>
            <p className="text-sm text-gray-500 truncate">{user.email}</p>
          </div>
        </div>

        <dl className="divide-y divide-gray-100">
          {campos.map((campo) => (
            <div
              key={campo.label}
              className="px-6 py-4 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-4"
            >
              <dt className="text-sm text-gray-500 sm:w-48 flex-shrink-0">{campo.label}</dt>
              <dd className="text-sm font-medium text-gray-900 break-words">{campo.value}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="mt-6 bg-white rounded-lg shadow-sm border p-6">
        <DatosForm user={user} updateProfile={updateProfile} addToast={addToast} />
      </div>

      <div className="mt-6 bg-white rounded-lg shadow-sm border p-6">
        <PasswordForm updateProfile={updateProfile} addToast={addToast} />
      </div>

      <div className="mt-6 flex flex-col sm:flex-row gap-3">
        <Link to="/mis-pedidos" className="sm:w-auto">
          <Button className="w-full sm:w-auto">Ver mis pedidos</Button>
        </Link>
        {user.rol === 'ADMIN' && (
          <Link to="/admin" className="sm:w-auto">
            <Button variant="outline" className="w-full sm:w-auto">
              Panel de administracion
            </Button>
          </Link>
        )}
        <Button
          variant="outline"
          onClick={handleLogout}
          className="w-full sm:w-auto sm:ml-auto text-red-600 border-red-200 hover:bg-red-50"
        >
          Cerrar sesion
        </Button>
      </div>
    </div>
  );
}
