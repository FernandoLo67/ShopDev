import { useState } from 'react';
import { Link } from 'react-router-dom';
import { forgotPassword } from '../api/auth';
import Input from '../components/ui/Input';
import Button from '../components/ui/Button';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [serverError, setServerError] = useState('');
  const [loading, setLoading] = useState(false);
  const [enviado, setEnviado] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setServerError('');

    if (!email.trim()) {
      setError('El email es obligatorio');
      return;
    }
    if (!/\S+@\S+\.\S+/.test(email)) {
      setError('Email no valido');
      return;
    }
    setError('');

    try {
      setLoading(true);
      await forgotPassword(email.trim());
      setEnviado(true);
    } catch (err) {
      setServerError(err.message);
    } finally {
      setLoading(false);
    }
  };

  if (enviado) {
    return (
      <div className="max-w-md mx-auto px-4 py-12 text-center">
        <h1 className="text-3xl font-bold text-gray-900 mb-4">Revisa tu correo</h1>
        <p className="text-gray-600 mb-8" role="status">
          Si <span className="font-medium">{email}</span> esta registrado, te enviamos un enlace
          para restablecer tu contrasena. El enlace vale 1 hora.
        </p>
        <Link to="/login" className="text-brand-600 hover:text-brand-700 font-medium">
          Volver a iniciar sesion
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-md mx-auto px-4 py-12">
      <h1 className="text-3xl font-bold text-gray-900 mb-2 text-center">
        Recuperar contrasena
      </h1>
      <p className="text-gray-500 text-center mb-8">
        Escribe tu email y te enviaremos un enlace para crear una nueva
      </p>

      {serverError && (
        <div className="mb-4 p-3 bg-red-100 text-red-700 rounded-lg text-sm" role="alert">
          {serverError}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <Input
          label="Email"
          id="email"
          name="email"
          type="email"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            if (error) setError('');
          }}
          error={error}
          placeholder="tu@email.com"
          autoComplete="email"
        />
        <Button type="submit" loading={loading} className="w-full">
          Enviar enlace
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-gray-500">
        <Link to="/login" className="text-brand-600 hover:text-brand-700 font-medium">
          Volver a iniciar sesion
        </Link>
      </p>
    </div>
  );
}
