import nodemailer from 'nodemailer';
import { env } from '../config/env.js';
import { logger } from './logger.js';

let transporter;

const getTransporter = () => {
  if (!env.smtpUrl) return null;
  if (!transporter) transporter = nodemailer.createTransport(env.smtpUrl);
  return transporter;
};

/**
 * Envia un correo de texto plano. Sin SMTP_URL configurado no se envia nada:
 * en desarrollo el mensaje se imprime en consola para poder copiar el enlace;
 * en produccion solo se avisa, porque el cuerpo puede llevar un token.
 */
export const sendMail = async ({ to, subject, text }) => {
  const smtp = getTransporter();

  if (!smtp) {
    if (env.isProd) {
      logger.warn(`SMTP_URL no configurado: no se envio el correo "${subject}"`);
    } else {
      logger.info(`[correo simulado] Para: ${to}\nAsunto: ${subject}\n${text}`);
    }
    return { enviado: false };
  }

  await smtp.sendMail({ from: env.mailFrom, to, subject, text });
  return { enviado: true };
};
