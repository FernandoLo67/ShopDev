import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { prismaMock, resetPrismaMock } from '../helpers/prismaMock.js';

vi.mock('../../src/config/prisma.js', () => ({ prisma: prismaMock }));

const { default: app } = await import('../../src/app.js');
const { env } = await import('../../src/config/env.js');

const ADMIN = { id: 9, nombre: 'Admin', email: 'admin@test.com', rol: 'ADMIN' };
const token = jwt.sign({ id: ADMIN.id, email: ADMIN.email, rol: ADMIN.rol }, env.jwtSecret, {
  algorithm: 'HS256',
  expiresIn: '1h',
});

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcsAAAANSURBVHjaY2Bg+M8AAAMBAQAY3Y2wAAAAAElFTkSuQmCC',
  'base64'
);

const CARPETA = path.resolve('uploads/products');
const archivos = () => (fs.existsSync(CARPETA) ? fs.readdirSync(CARPETA) : []);

let antes;
beforeEach(() => {
  resetPrismaMock();
  prismaMock.user.findUnique.mockResolvedValue(ADMIN);
  prismaMock.category.findUnique.mockResolvedValue({ id: 1 });
  antes = new Set(archivos());
});

afterEach(() => {
  // Limpia lo que haya dejado el test para no ensuciar uploads/
  archivos()
    .filter((nombre) => !antes.has(nombre))
    .forEach((nombre) => fs.rmSync(path.join(CARPETA, nombre), { force: true }));
});

const nuevosArchivos = () => archivos().filter((nombre) => !antes.has(nombre));

const subir = (campos) => {
  const req = request(app).post('/api/products').set('Authorization', `Bearer ${token}`);
  Object.entries(campos).forEach(([clave, valor]) => req.field(clave, valor));
  return req.attach('imagen', PNG, { filename: 'foto.png', contentType: 'image/png' });
};

const VALIDOS = { nombre: 'Gorra', descripcion: 'Gorra de algodon', precio: '99.00', stock: '5', categoryId: '1' };

describe('POST /api/products con imagen (almacenamiento local)', () => {
  it('guarda la ruta relativa y deja el archivo en disco', async () => {
    prismaMock.product.create.mockImplementation(async ({ data }) => ({ id: 1, ...data }));

    const res = await subir(VALIDOS);

    expect(res.status).toBe(201);
    expect(res.body.data.imagenUrl).toMatch(/^products\/[0-9a-f-]+\.png$/);
    expect(nuevosArchivos()).toHaveLength(1);
  });

  // Regresion: antes quedaba un archivo huerfano cuando la validacion de campos
  // fallaba despues de que multer guardara la imagen.
  it('no deja el archivo en disco si los campos son invalidos', async () => {
    const res = await subir({ ...VALIDOS, precio: '-5' });

    expect(res.status).toBe(400);
    expect(nuevosArchivos()).toHaveLength(0);
    expect(prismaMock.product.create).not.toHaveBeenCalled();
  });

  it('no deja el archivo en disco si falla al guardar en la base de datos', async () => {
    prismaMock.product.create.mockRejectedValue(new Error('base de datos caida'));

    const res = await subir(VALIDOS);

    expect(res.status).toBe(500);
    expect(nuevosArchivos()).toHaveLength(0);
  });
});

describe('DELETE /api/products/:id', () => {
  it('borra del disco la imagen del producto eliminado', async () => {
    const nombre = 'a-borrar-test.png';
    fs.mkdirSync(CARPETA, { recursive: true });
    fs.writeFileSync(path.join(CARPETA, nombre), PNG);
    antes.add(nombre);
    prismaMock.product.findUnique.mockResolvedValue({
      id: 4,
      imagenUrl: `products/${nombre}`,
      _count: { orderItems: 0 },
    });
    prismaMock.cartItem.deleteMany.mockResolvedValue({});
    prismaMock.product.delete.mockResolvedValue({});

    const res = await request(app)
      .delete('/api/products/4')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(204);
    expect(fs.existsSync(path.join(CARPETA, nombre))).toBe(false);
  });
});
