import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

// La configuracion se inyecta: env.js lee process.env una sola vez al importarse
const config = vi.hoisted(() => ({ cloudinary: null }));
vi.mock('../../src/config/env.js', () => ({
  env: {
    get cloudinary() {
      return config.cloudinary;
    },
  },
}));

const {
  storeUploadedImage,
  removeStoredImage,
  publicIdDesdeUrl,
  firmar,
  cloudinaryActivo,
} = await import('../../src/utils/imageStorage.js');

const NUBE = { apiKey: '123456', apiSecret: 'secreto-de-prueba', cloudName: 'mi-tienda' };
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcsAAAANSURBVHjaY2Bg+M8AAAMBAQAY3Y2wAAAAAElFTkSuQmCC',
  'base64'
);

let temporal;
const crearArchivo = () => {
  const filename = `${crypto.randomUUID()}.png`;
  const ruta = path.resolve('uploads/products', filename);
  fs.mkdirSync(path.dirname(ruta), { recursive: true });
  fs.writeFileSync(ruta, PNG);
  temporal.push(ruta);
  return { path: ruta, filename, mimetype: 'image/png' };
};

const respuestaJson = (cuerpo, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => cuerpo,
});

beforeEach(() => {
  temporal = [];
  config.cloudinary = null;
  vi.stubGlobal('fetch', vi.fn());
});

afterEach(() => {
  vi.unstubAllGlobals();
  temporal.forEach((ruta) => fs.rmSync(ruta, { force: true }));
});

describe('firma de Cloudinary', () => {
  // Ejemplo de la documentacion de Cloudinary (api_secret "abcd"): es un vector
  // independiente, no calculado con este mismo codigo.
  it('coincide con el ejemplo publicado en la documentacion', () => {
    const firma = firmar(
      {
        timestamp: 1315060510,
        public_id: 'sample_image',
        eager: 'w_400,h_300,c_pad|w_260,h_200,c_crop',
      },
      'abcd'
    );

    expect(firma).toBe('bfd09f95f331f558cbd1320e67aa8d488770583e');
  });

  it('no depende del orden en que se pasan los parametros', () => {
    expect(firmar({ b: 2, a: 1 }, 's')).toBe(firmar({ a: 1, b: 2 }, 's'));
  });
});

describe('storeUploadedImage sin Cloudinary', () => {
  it('guarda la ruta relativa y deja el archivo en disco', async () => {
    const archivo = crearArchivo();

    const valor = await storeUploadedImage(archivo);

    expect(valor).toBe(`products/${archivo.filename}`);
    expect(fs.existsSync(archivo.path)).toBe(true);
    expect(fetch).not.toHaveBeenCalled();
    expect(cloudinaryActivo()).toBe(false);
  });

  it('devuelve null si no se subio ningun archivo', async () => {
    expect(await storeUploadedImage(undefined)).toBeNull();
  });
});

describe('storeUploadedImage con Cloudinary', () => {
  beforeEach(() => {
    config.cloudinary = NUBE;
  });

  it('sube el archivo firmado y devuelve la URL https', async () => {
    const archivo = crearArchivo();
    fetch.mockResolvedValue(
      respuestaJson({ secure_url: 'https://res.cloudinary.com/mi-tienda/image/upload/v1/shopdev/products/x.png' })
    );

    const valor = await storeUploadedImage(archivo);

    expect(valor).toBe('https://res.cloudinary.com/mi-tienda/image/upload/v1/shopdev/products/x.png');

    const [url, opciones] = fetch.mock.calls[0];
    expect(url).toBe('https://api.cloudinary.com/v1_1/mi-tienda/image/upload');
    expect(opciones.method).toBe('POST');

    const form = opciones.body;
    expect(form.get('api_key')).toBe('123456');
    expect(form.get('folder')).toBe('shopdev/products');
    expect(form.get('file')).toBeInstanceOf(Blob);
    expect(form.get('signature')).toBe(
      firmar({ folder: 'shopdev/products', timestamp: Number(form.get('timestamp')) }, NUBE.apiSecret)
    );
  });

  it('nunca envia el secreto de la API', async () => {
    fetch.mockResolvedValue(respuestaJson({ secure_url: 'https://res.cloudinary.com/mi-tienda/image/upload/a.png' }));

    await storeUploadedImage(crearArchivo());

    const form = fetch.mock.calls[0][1].body;
    expect([...form.values()].map(String)).not.toContain(NUBE.apiSecret);
    expect([...form.keys()]).not.toContain('api_secret');
  });

  it('borra la copia local despues de subirla', async () => {
    const archivo = crearArchivo();
    fetch.mockResolvedValue(respuestaJson({ secure_url: 'https://res.cloudinary.com/mi-tienda/image/upload/a.png' }));

    await storeUploadedImage(archivo);

    expect(fs.existsSync(archivo.path)).toBe(false);
  });

  it('responde 502 y borra la copia local si Cloudinary falla', async () => {
    const archivo = crearArchivo();
    fetch.mockResolvedValue(respuestaJson({ error: { message: 'Invalid Signature' } }, 401));

    await expect(storeUploadedImage(archivo)).rejects.toMatchObject({ statusCode: 502 });
    expect(fs.existsSync(archivo.path)).toBe(false);
  });

  it('responde 502 si la red falla', async () => {
    const archivo = crearArchivo();
    fetch.mockRejectedValue(new Error('ECONNRESET'));

    await expect(storeUploadedImage(archivo)).rejects.toMatchObject({ statusCode: 502 });
  });

  it('no filtra el detalle del error de Cloudinary al cliente', async () => {
    fetch.mockResolvedValue(respuestaJson({ error: { message: 'detalle interno 123456' } }, 400));

    const error = await storeUploadedImage(crearArchivo()).catch((e) => e);

    expect(error.message).not.toContain('detalle interno');
  });
});

describe('publicIdDesdeUrl', () => {
  it.each([
    ['https://res.cloudinary.com/n/image/upload/v1699999999/shopdev/products/abc.jpg', 'shopdev/products/abc'],
    ['https://res.cloudinary.com/n/image/upload/shopdev/products/abc.png', 'shopdev/products/abc'],
    ['https://res.cloudinary.com/n/image/upload/v12/shopdev/products/abc.webp?x=1', 'shopdev/products/abc'],
  ])('extrae el public_id de %s', (url, esperado) => {
    expect(publicIdDesdeUrl(url)).toBe(esperado);
  });

  it('devuelve null si la URL no es de subida de Cloudinary', () => {
    expect(publicIdDesdeUrl('https://images.unsplash.com/photo-1?w=600')).toBeNull();
  });
});

describe('removeStoredImage', () => {
  it('borra del disco las rutas relativas', async () => {
    const archivo = crearArchivo();

    await removeStoredImage(`products/${archivo.filename}`);

    expect(fs.existsSync(archivo.path)).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('no hace nada con un valor vacio', async () => {
    await removeStoredImage(null);
    await removeStoredImage('');

    expect(fetch).not.toHaveBeenCalled();
  });

  it('no toca las URLs externas, como las del seed', async () => {
    config.cloudinary = NUBE;

    await removeStoredImage('https://images.unsplash.com/photo-1629949009765-40fc74c9ec21?w=600');

    expect(fetch).not.toHaveBeenCalled();
  });

  it('no borra imagenes de la nube de otra persona', async () => {
    config.cloudinary = NUBE;

    await removeStoredImage('https://res.cloudinary.com/otra-nube/image/upload/v1/shopdev/products/a.png');

    expect(fetch).not.toHaveBeenCalled();
  });

  it('destruye en Cloudinary las imagenes de la nube configurada, con firma', async () => {
    config.cloudinary = NUBE;
    fetch.mockResolvedValue(respuestaJson({ result: 'ok' }));

    await removeStoredImage('https://res.cloudinary.com/mi-tienda/image/upload/v7/shopdev/products/a.png');

    const [url, opciones] = fetch.mock.calls[0];
    expect(url).toBe('https://api.cloudinary.com/v1_1/mi-tienda/image/destroy');
    const form = opciones.body;
    expect(form.get('public_id')).toBe('shopdev/products/a');
    expect(form.get('signature')).toBe(
      firmar({ public_id: 'shopdev/products/a', timestamp: Number(form.get('timestamp')) }, NUBE.apiSecret)
    );
  });

  it('no lanza aunque Cloudinary falle: una imagen huerfana no debe romper la peticion', async () => {
    config.cloudinary = NUBE;
    fetch.mockRejectedValue(new Error('sin red'));

    await expect(
      removeStoredImage('https://res.cloudinary.com/mi-tienda/image/upload/v7/shopdev/products/a.png')
    ).resolves.toBeUndefined();
  });
});
