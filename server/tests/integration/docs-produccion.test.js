import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import { prismaMock } from '../helpers/prismaMock.js';

vi.mock('../../src/config/prisma.js', () => ({ prisma: prismaMock }));

// La app lee env.enableDocs al crearse, asi que se inyecta antes de importarla
const config = vi.hoisted(() => ({ enableDocs: false }));
vi.mock('../../src/config/env.js', async (importOriginal) => {
  const real = await importOriginal();
  return {
    env: new Proxy(
      { ...real.env },
      { get: (objetivo, clave) => (clave === 'enableDocs' ? config.enableDocs : objetivo[clave]) }
    ),
  };
});

describe('documentacion de la API cuando esta desactivada (produccion)', () => {
  it('/api/docs.json responde 404', async () => {
    const { default: app } = await import('../../src/app.js');

    const res = await request(app).get('/api/docs.json');

    expect(res.status).toBe(404);
  });

  it('/api/docs/ responde 404', async () => {
    const { default: app } = await import('../../src/app.js');

    const res = await request(app).get('/api/docs/');

    expect(res.status).toBe(404);
  });

  it('el resto de la API sigue funcionando', async () => {
    const { default: app } = await import('../../src/app.js');
    prismaMock.$queryRaw = vi.fn().mockResolvedValue([{ '?column?': 1 }]);

    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
  });
});
