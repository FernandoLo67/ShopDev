import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { resetPassword } from '../api/auth';
import Input from '../components/ui/Input';
import Button from '../components/ui/Button';
import EmptyState from '../components/ui/EmptyState';

const MIN_PASSWORD = 8;

export default function ResetPassword() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get('token') || '';

  const [form, setForm] = useState({ password: '', confirmar: '' });
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [loading, setLoading] = useState(false);

  if (!token) {
    return (
      <div className="max-w-md mx-auto px-4 py-12">
        <EmptyState
          icon="alert"
          title="Enlace no valido"
          description="Falta el codigo de recuperacion. Pide un enlace nuevo desde la pantalla de inicio de sesion."
          action={
            <Link to="/recuperar-password">
              <Button variant="outline">Pedir un enlace nuevo</Button>
            </Link>
          }
        />
      </div>
    );
  }

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
    if (errors[e.target.name]) setErrors({ ...errors, [e.target.name]: '' });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setServerError('');

    const errs = {};
    if (form.password.length < MIN_PASSWORD) errs.password = `Minimo ${MIN_PASSWORD} caracteres`;
    if (form.confirmar !== form.password) errs.confirmar = 'Las contrasenas no coinciden';
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;

    try {
      setLoading(true);
      await resetPassword(token, form.password);
      navigate('/login', {
        replace: true,
        state: { message: 'Contrasena actualizada. Ya puedes iniciar sesion.' },
      });
    } catch (err) {
      setServerError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-md mx-auto px-4 py-12">
      <h1 className="text-3xl font-bold text-gray-900 mb-2 text-center">Nueva contrasena</h1>
      <p className="text-gray-500 text-center mb-8">Elige una contrasena de al menos 8 caracteres</p>

      {serverError && (
        <div className="mb-4 p-3 bg-red-100 text-red-700 rounded-lg text-sm" role="alert">
          {serverError}{' '}
          <Link to="/recuperar-password" className="underline font-medium">
            Pedir un enlace nuevo
          </Link>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <Input
          label="Contrasena nueva"
          id="password"
          name="password"
          type="password"
          value={form.password}
          onChange={handleChange}
          error={errors.password}
          autoComplete="new-password"
        />
        <Input
          label="Repite la contrasena"
          id="confirmar"
          name="confirmar"
          type="password"
          value={form.confirmar}
          onChange={handleChange}
          error={errors.confirmar}
          autoComplete="new-password"
        />
        <Button type="submit" loading={loading} className="w-full">
          Guardar contrasena
        </Button>
      </form>
    </div>
  );
}
