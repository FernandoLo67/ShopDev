# Guia de contribucion

Gracias por querer mejorar ShopDev. Esta guia resume como trabajar en el repositorio.

## Preparar el entorno

Sigue la seccion **Instalacion** del [README](README.md). Necesitas Node.js 22 o superior
(`.nvmrc` lo fija) y PostgreSQL, ya sea con `npm run db:up` (Docker) o una instancia propia.

```bash
npm run install:all
cp server/.env.example server/.env   # y rellena los valores
cp client/.env.example client/.env
npm run migrate && npm run seed
```

## Flujo de trabajo

1. Crea una rama desde `master`: `feature/nombre-corto` o `fix/nombre-corto`.
2. Haz cambios pequenos y enfocados; un cambio por pull request.
3. Antes de abrirlo, comprueba que todo pasa en local:

   ```bash
   npm run lint:server && npm run lint:client
   npm test
   ```

4. Si tocas la interfaz, prueba tambien el flujo en el navegador. Las pruebas E2E
   (`npm run test:e2e`) cubren el recorrido de compra.
5. Abre el pull request contra `master` y rellena la plantilla. La CI debe quedar en verde.

## Convenciones

- **Commits** en espanol, con un prefijo y una frase en minusculas que diga *que* cambia:
  `feat:`, `fix:`, `docs:`, `test:`, `ci:`, `refactor:`.
  Ejemplo: `fix: no mostrar un error de pago despues de cobrar en el checkout`.
- **Backend:** rutas, controladores, servicios y Prisma van en capas separadas
  (`routes` -> `controllers` -> `services`). La validacion va en `validators/` y los errores
  se lanzan con `ApiError`.
- **Frontend:** componentes de presentacion en `components/ui`, paginas en `pages`,
  llamadas a la API en `api/`.
- **Precios:** se guardan como `Decimal` y se muestran en quetzales con `formatPrice`.

## Pruebas

- Todo cambio de comportamiento lleva su prueba. Un arreglo de bug debe incluir una prueba
  que falle sin el arreglo.
- Los tests de integracion del backend sustituyen Prisma por un mock
  (`server/tests/helpers/prismaMock.js`); si anades un modelo, agregalo ahi.
- Si anades o cambias una ruta de la API, actualiza `server/src/docs/openapi.js`: un test
  compara el spec con las rutas reales y falla si se desfasan.

## Base de datos

Los cambios de esquema se hacen en `server/prisma/schema.prisma` y se acompanan de una
migracion en `server/prisma/migrations/`. No edites migraciones ya aplicadas.

## Seguridad

- Nunca subas archivos `.env` ni claves. Usa los archivos `.env.example`.
- Si encuentras una vulnerabilidad, no abras un issue publico: avisa directamente a la
  persona que mantiene el repositorio.
