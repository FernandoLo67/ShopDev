import 'dotenv/config';

const required = ['DATABASE_URL', 'JWT_SECRET'];

const missing = required.filter((key) => !process.env[key]);
if (missing.length > 0) {
  console.error(`Variables de entorno obligatorias no definidas: ${missing.join(', ')}`);
  process.exit(1);
}

const VALID_ENVS = ['development', 'production', 'test'];
const nodeEnv = process.env.NODE_ENV || 'production';
if (!VALID_ENVS.includes(nodeEnv)) {
  console.error(`NODE_ENV invalido: "${process.env.NODE_ENV}". Valores validos: ${VALID_ENVS.join(', ')}`);
  process.exit(1);
}

const jwtSecret = process.env.JWT_SECRET;
if (jwtSecret.length < 32) {
  console.error('JWT_SECRET debe tener al menos 32 caracteres');
  process.exit(1);
}
if (jwtSecret === 'cambia_esto_por_un_secreto_largo_de_32_caracteres_minimo') {
  console.error('JWT_SECRET contiene el valor placeholder. Genera un secreto seguro.');
  process.exit(1);
}

// CLOUDINARY_URL=cloudinary://API_KEY:API_SECRET@CLOUD_NAME (formato del panel de Cloudinary).
// Si no esta definida, las imagenes se guardan en el disco del servidor.
const parseCloudinary = (valor) => {
  if (!valor) return null;
  try {
    const url = new URL(valor);
    if (url.protocol !== 'cloudinary:' || !url.username || !url.password || !url.hostname) {
      throw new Error('formato');
    }
    return {
      apiKey: decodeURIComponent(url.username),
      apiSecret: decodeURIComponent(url.password),
      cloudName: url.hostname,
    };
  } catch {
    console.error('CLOUDINARY_URL no es valida. Formato: cloudinary://API_KEY:API_SECRET@CLOUD_NAME');
    process.exit(1);
  }
};

// Pagos con Stripe: se activan solo si estan las dos claves. Sin ellas el checkout usa
// el pago simulado. Las claves de prueba empiezan por sk_test_ y pk_test_.
const parseStripe = (secretKey, publishableKey) => {
  if (!secretKey && !publishableKey) return null;
  if (!secretKey?.startsWith('sk_') || !publishableKey?.startsWith('pk_')) {
    console.error('Stripe requiere STRIPE_SECRET_KEY (sk_...) y STRIPE_PUBLISHABLE_KEY (pk_...) juntas');
    process.exit(1);
  }
  return { secretKey, publishableKey };
};

export const env = Object.freeze({
  nodeEnv,
  port: Number(process.env.PORT) || 4000,
  databaseUrl: process.env.DATABASE_URL,
  jwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  bcryptRounds: Number(process.env.BCRYPT_ROUNDS) || 10,
  // Frontend: se usa para armar el enlace de recuperacion de contrasena
  clientUrl: process.env.CLIENT_URL || process.env.CORS_ORIGIN || 'http://localhost:5173',
  // La documentacion interactiva (/api/docs) esta activa en desarrollo; en produccion
  // solo si se define ENABLE_DOCS=true.
  enableDocs: process.env.ENABLE_DOCS ? process.env.ENABLE_DOCS === 'true' : nodeEnv !== 'production',
  smtpUrl: process.env.SMTP_URL || '',
  cloudinary: parseCloudinary(process.env.CLOUDINARY_URL),
  stripe: parseStripe(process.env.STRIPE_SECRET_KEY, process.env.STRIPE_PUBLISHABLE_KEY),
  mailFrom: process.env.MAIL_FROM || 'ShopDev <no-reply@shopdev.local>',
  get isProd() {
    return this.nodeEnv === 'production';
  },
  get isDev() {
    return this.nodeEnv === 'development';
  },
});
