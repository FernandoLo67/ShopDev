import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { env } from '../config/env.js';
import { ApiError } from './ApiError.js';
import { logger } from './logger.js';

// Donde se guardan las imagenes de producto:
// - Con CLOUDINARY_URL: en Cloudinary (sobreviven a los redeploys en hostings de disco efimero).
//   En la base de datos se guarda la URL https completa.
// - Sin ella: en el disco del servidor. Se guarda la ruta relativa "products/<archivo>".
//
// multer ya dejo el archivo en disco y verifyImageContent comprobo su contenido,
// asi que aqui solo se decide si ese archivo se queda o se sube.

const CARPETA = 'shopdev/products';

export const cloudinaryActivo = () => env.cloudinary !== null;

export const firmar = (parametros, apiSecret) => {
  const base = Object.keys(parametros)
    .sort()
    .map((clave) => `${clave}=${parametros[clave]}`)
    .join('&');
  return crypto.createHash('sha1').update(base + apiSecret).digest('hex');
};

const borrarLocal = (rutaRelativa) => {
  if (!rutaRelativa) return;
  try {
    fs.unlinkSync(path.resolve('uploads', rutaRelativa));
  } catch {
    // best-effort
  }
};

// https://res.cloudinary.com/<nube>/image/upload/v123/shopdev/products/abc.jpg
// -> shopdev/products/abc
export const publicIdDesdeUrl = (url) => {
  const marca = '/image/upload/';
  const inicio = url.indexOf(marca);
  if (inicio === -1) return null;
  const resto = url.slice(inicio + marca.length).split(/[?#]/)[0];
  return resto.replace(/^v\d+\//, '').replace(/\.[^./]+$/, '') || null;
};

const esDeNuestraNube = (valor) =>
  cloudinaryActivo() && valor.startsWith(`https://res.cloudinary.com/${env.cloudinary.cloudName}/`);

const subirACloudinary = async (archivo) => {
  const { apiKey, apiSecret, cloudName } = env.cloudinary;
  const timestamp = Math.floor(Date.now() / 1000);
  const parametros = { folder: CARPETA, timestamp };

  const form = new FormData();
  form.append('file', new Blob([fs.readFileSync(archivo.path)], { type: archivo.mimetype }), archivo.filename);
  form.append('api_key', apiKey);
  form.append('folder', parametros.folder);
  form.append('timestamp', String(timestamp));
  form.append('signature', firmar(parametros, apiSecret));

  const respuesta = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
    method: 'POST',
    body: form,
    signal: AbortSignal.timeout(15_000),
  });

  const datos = await respuesta.json().catch(() => ({}));
  if (!respuesta.ok || !datos.secure_url) {
    throw new Error(datos.error?.message || `Cloudinary respondio ${respuesta.status}`);
  }
  return datos.secure_url;
};

/**
 * Devuelve el valor que se guarda en la columna imagen_url para el archivo subido.
 * Si se sube a Cloudinary, la copia local se borra.
 */
export const storeUploadedImage = async (archivo) => {
  if (!archivo) return null;

  if (!cloudinaryActivo()) {
    return `products/${archivo.filename}`;
  }

  try {
    return await subirACloudinary(archivo);
  } catch (err) {
    logger.error(`No se pudo subir la imagen a Cloudinary: ${err.message}`);
    throw new ApiError(502, 'No se pudo guardar la imagen. Intenta de nuevo');
  } finally {
    // Suba o falle, el archivo temporal ya no hace falta
    borrarLocal(`products/${archivo.filename}`);
  }
};

/**
 * Elimina una imagen guardada antes (local o de Cloudinary). Nunca lanza:
 * un fallo aqui deja una imagen huerfana, pero no debe romper la peticion.
 * Las URLs externas (como las del seed) no se tocan.
 */
export const removeStoredImage = async (valor) => {
  if (!valor) return;

  if (!/^https?:\/\//i.test(valor)) {
    borrarLocal(valor);
    return;
  }

  if (!esDeNuestraNube(valor)) return;

  const publicId = publicIdDesdeUrl(valor);
  if (!publicId) return;

  try {
    const { apiKey, apiSecret, cloudName } = env.cloudinary;
    const timestamp = Math.floor(Date.now() / 1000);
    const form = new FormData();
    form.append('public_id', publicId);
    form.append('api_key', apiKey);
    form.append('timestamp', String(timestamp));
    form.append('signature', firmar({ public_id: publicId, timestamp }, apiSecret));

    const respuesta = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/destroy`, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(10_000),
    });
    if (!respuesta.ok) logger.warn(`Cloudinary no borro ${publicId}: ${respuesta.status}`);
  } catch (err) {
    logger.warn(`No se pudo borrar ${publicId} de Cloudinary: ${err.message}`);
  }
};
