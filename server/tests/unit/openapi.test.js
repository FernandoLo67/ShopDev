import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import { prismaMock } from '../helpers/prismaMock.js';

vi.mock('../../src/config/prisma.js', () => ({ prisma: prismaMock }));

const { default: app } = await import('../../src/app.js');
const { openapi } = await import('../../src/docs/openapi.js');

const METODOS = ['get', 'post', 'put', 'delete', 'patch'];

// Express 4 guarda el prefijo de cada router como una expresion regular:
// router.use('/auth', r) produce /^\/auth\/?(?=\/|$)/i
const prefijoDe = (layer) =>
  layer.regexp.source
    .replace('^', '')
    .replace('\\/?(?=\\/|$)', '')
    .replace(/\\\//g, '/');

const recorrer = (stack, prefijo = '') => {
  const rutas = [];
  for (const layer of stack) {
    if (layer.route) {
      for (const metodo of Object.keys(layer.route.methods)) {
        rutas.push(`${metodo.toUpperCase()} ${prefijo}${layer.route.path}`);
      }
    } else if (layer.name === 'router' && layer.handle.stack) {
      rutas.push(...recorrer(layer.handle.stack, prefijo + prefijoDe(layer)));
    }
  }
  return rutas;
};

const rutasReales = () =>
  recorrer(app._router.stack)
    .filter((ruta) => ruta.includes(' /api/') && !ruta.includes('/api/docs'))
    .map((ruta) =>
      ruta
        .replace(' /api', ' ')
        .replace(/:(\w+)/g, '{$1}')
        // router.get('/') deja una barra final: /health/ equivale a /health
        .replace(/(\S)\/$/, '$1')
    );

const rutasDocumentadas = () =>
  Object.entries(openapi.paths).flatMap(([ruta, operaciones]) =>
    Object.keys(operaciones)
      .filter((clave) => METODOS.includes(clave))
      .map((metodo) => `${metodo.toUpperCase()} ${ruta}`)
  );

describe('documentacion OpenAPI', () => {
  it('documenta todas las rutas que existen en Express', () => {
    const sinDocumentar = rutasReales().filter((ruta) => !rutasDocumentadas().includes(ruta));

    expect(sinDocumentar).toEqual([]);
  });

  it('no documenta rutas que ya no existen', () => {
    const reales = rutasReales();
    const fantasma = rutasDocumentadas().filter((ruta) => !reales.includes(ruta));

    expect(fantasma).toEqual([]);
  });

  it('el recorrido encuentra un numero razonable de rutas (el test no esta vacio)', () => {
    expect(rutasReales().length).toBeGreaterThan(30);
  });

  it('cada operacion declara etiqueta, resumen y respuestas', () => {
    const etiquetas = openapi.tags.map((tag) => tag.name);

    for (const [ruta, operaciones] of Object.entries(openapi.paths)) {
      for (const metodo of Object.keys(operaciones).filter((m) => METODOS.includes(m))) {
        const op = operaciones[metodo];
        const id = `${metodo.toUpperCase()} ${ruta}`;
        expect(op.summary, id).toBeTruthy();
        expect(etiquetas, id).toContain(op.tags?.[0]);
        expect(Object.keys(op.responses ?? {}).length, id).toBeGreaterThan(0);
      }
    }
  });

  it('las rutas protegidas declaran el esquema de seguridad y responden 401', () => {
    const publicas = ['/health', '/auth/register', '/auth/login', '/auth/forgot-password', '/auth/reset-password', '/categories', '/products', '/products/{id}', '/payments/config'];

    for (const [ruta, operaciones] of Object.entries(openapi.paths)) {
      for (const metodo of Object.keys(operaciones).filter((m) => METODOS.includes(m))) {
        const op = operaciones[metodo];
        const esPublica = publicas.includes(ruta) && (metodo === 'get' || ruta.startsWith('/auth/') || ruta === '/auth/login');
        if (esPublica) continue;
        expect(op.security, `${metodo} ${ruta}`).toEqual([{ bearerAuth: [] }]);
        expect(op.responses[401], `${metodo} ${ruta}`).toBeDefined();
      }
    }
  });

  it('todas las referencias $ref apuntan a un esquema que existe', () => {
    const texto = JSON.stringify(openapi);
    const refs = [...texto.matchAll(/#\/components\/schemas\/(\w+)/g)].map((m) => m[1]);

    expect(refs.length).toBeGreaterThan(0);
    for (const nombre of new Set(refs)) {
      expect(openapi.components.schemas[nombre], nombre).toBeDefined();
    }
  });

  it('el estado de pedido documentado coincide con los valores del backend', () => {
    expect(openapi.components.schemas.OrderStatus.enum).toEqual([
      'PENDIENTE',
      'PAGADO',
      'ENVIADO',
      'CANCELADO',
    ]);
  });
});

describe('endpoints de documentacion', () => {
  it('GET /api/docs.json devuelve el spec', async () => {
    const res = await request(app).get('/api/docs.json');

    expect(res.status).toBe(200);
    expect(res.body.openapi).toBe('3.0.3');
    expect(res.body.paths['/orders/{id}/cancel']).toBeDefined();
  });

  it('GET /api/docs/ sirve la interfaz de Swagger', async () => {
    const res = await request(app).get('/api/docs/');

    expect(res.status).toBe(200);
    expect(res.text).toContain('swagger-ui');
  });
});
