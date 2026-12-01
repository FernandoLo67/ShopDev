# ShopDev

Tienda en linea fullstack con React, Node.js, Express, Prisma y PostgreSQL. Los precios van en quetzales (GTQ) y el pago es simulado o, de forma opcional, con Stripe en modo de prueba.

![CI](https://github.com/FernandoLo67/ShopDev/actions/workflows/ci.yml/badge.svg)

## Sobre este proyecto

ShopDev es un **proyecto de practica**: lo construi para aprender y mostrar una tienda en linea
completa de punta a punta (React, Express, Prisma, PostgreSQL, pruebas, CI y despliegue). No esta
pensado para vender de verdad tal como esta.

- **Los pagos son una demo.** Por defecto el pago es simulado y no se cobra nada. Hay una integracion
  opcional con Stripe en modo de prueba, pero se probo con simulaciones del SDK, no contra Stripe real.
  No uses claves `live` sin revisarla antes.
- **Cloudinary y el correo de recuperacion** tambien son opcionales y estan probados solo con simulaciones.
- **Faltan cosas de un negocio real:** impuestos y envios, facturacion, politicas legales, moderacion,
  monitoreo y copias de seguridad de la base de datos.
- **Los datos son de ejemplo** (productos, imagenes y cuentas del seed).

Lo que si esta cuidado, y es donde puse el esfuerzo: arquitectura por capas, validacion en el servidor,
autorizacion por roles, transacciones para el stock, pruebas automaticas (unitarias, de integracion y E2E),
documentacion de la API y una CI que lo ejecuta todo.

## Capturas

| Inicio | Catalogo |
|--------|----------|
| ![Inicio](docs/screenshots/inicio.jpg) | ![Catalogo](docs/screenshots/catalogo.jpg) |

| Panel: dashboard | Panel: pedidos |
|------------------|----------------|
| ![Dashboard](docs/screenshots/admin-dashboard.jpg) | ![Pedidos](docs/screenshots/admin-pedidos.jpg) |

## Stack tecnologico

| Capa | Tecnologia |
|------|-----------|
| Frontend | React 18, Vite, TailwindCSS |
| Backend | Node.js, Express, Prisma ORM |
| Base de datos | PostgreSQL 16 (Docker) |
| Autenticacion | JWT + bcrypt |
| Pagos (opcional) | Stripe |
| Imagenes (opcional) | Cloudinary |
| Documentacion de la API | OpenAPI + Swagger UI |
| Testing | Vitest, Supertest, React Testing Library, Playwright |
| CI | GitHub Actions |

## Funcionalidades

- Registro e inicio de sesion con JWT
- Catalogo de productos con filtros, busqueda y paginacion
- Precios en quetzales (GTQ)
- Gestion de categorias con slugs
- Carrito de compras persistente
- Checkout con pago simulado o con Stripe (opcional, ver abajo)
- Panel de administracion (CRUD productos, categorias, pedidos, usuarios)
- Subida de imagenes con validacion (tipo, tamano y contenido real del archivo)
- Cancelacion de pedidos con devolucion de stock
- Perfil editable y cambio de contrasena
- Recuperacion de contrasena por correo (token de un solo uso)
- Los tokens JWT se invalidan al cambiar o restablecer la contrasena
- Roles de usuario (admin / cliente)
- Rate limiting y headers de seguridad
- API documentada con OpenAPI (Swagger UI en `/api/docs`)

## Requisitos previos

- Node.js >= 22 LTS (lo exige jsdom, usado en los tests del frontend)
- PostgreSQL 16, o Docker y Docker Compose para levantarlo
- npm

## Instalacion

```bash
# 1. Clonar el repositorio
git clone https://github.com/FernandoLo67/ShopDev.git
cd ShopDev

# 2. Levantar PostgreSQL
npm run db:up

# 3. Configurar variables de entorno
cp server/.env.example server/.env
cp client/.env.example client/.env
# Editar server/.env con tus valores

# 4. Instalar dependencias
npm run install:all

# 5. Ejecutar migraciones
npm run migrate

# 6. Cargar datos iniciales (ver "Datos de ejemplo")
npm run seed

# 7. Iniciar desarrollo
npm run dev:server   # API en http://localhost:4000
npm run dev:client   # Cliente en http://localhost:5173
```

### Alternativa: la API y la base de datos con Docker

Levanta PostgreSQL y la API (aplica las migraciones al arrancar) sin instalar Node para el
backend. El frontend no va en el compose: se sigue ejecutando con `npm run dev:client`.

```bash
cp .env.example .env     # define POSTGRES_PASSWORD y JWT_SECRET (minimo 32 caracteres)
docker compose up --build

# Datos de ejemplo. La imagen corre en produccion y el seed se niega en ese modo,
# por eso se fuerza el entorno solo para este comando:
docker compose exec -e NODE_ENV=development api node prisma/seed.js
```

La API queda en http://localhost:4000 (corre como usuario sin privilegios) y las imagenes
subidas viven en el volumen `shopdev_uploads`. Los datos de la base persisten en
`shopdev_pgdata` aunque hagas `docker compose down`; para borrarlos, `docker compose down -v`.
Si falta `JWT_SECRET`, Compose se detiene con un mensaje que lo indica.

### Datos de ejemplo

`npm run seed` crea 3 categorias, 6 productos y dos cuentas para probar en local:

| Cuenta | Email | Contrasena por defecto |
|--------|-------|------------------------|
| Administrador | `admin@shopdev.com` | `Admin123!` |
| Cliente | `cliente@shopdev.com` | `Cliente123!` |

Son solo para desarrollo: se pueden cambiar con `SEED_ADMIN_PASSWORD` y
`SEED_CLIENT_PASSWORD`, y el seed se niega a ejecutarse con `NODE_ENV=production`.
Es idempotente: no pisa productos que ya existen, asi que una base sembrada antes de
pasar a quetzales conserva sus precios anteriores hasta que los edites desde el panel.

## Scripts disponibles

| Comando | Descripcion |
|---------|------------|
| `npm run db:up` | Levantar PostgreSQL con Docker |
| `npm run db:down` | Detener PostgreSQL |
| `npm run install:all` | Instalar dependencias de server y client |
| `npm run dev:server` | Iniciar servidor en modo desarrollo |
| `npm run dev:client` | Iniciar cliente en modo desarrollo |
| `npm run migrate` | Ejecutar migraciones de Prisma |
| `npm run seed` | Cargar datos iniciales |
| `npm test` | Ejecutar los tests de server y client |
| `npm run test:server` | Solo los tests del backend |
| `npm run test:client` | Solo los tests del frontend |
| `npm run test:e2e` | Pruebas de extremo a extremo con Playwright |
| `npm run lint:server` | Analisis estatico del backend |
| `npm run lint:client` | Analisis estatico del frontend |
| `npm run build:client` | Compilar el frontend para produccion |

## Estructura del proyecto

```
ShopDev/
├── client/                # Frontend React + Vite
│   ├── src/
│   │   ├── api/           # Cliente axios y llamadas por recurso
│   │   ├── components/    # Componentes reutilizables (ui, layout, admin, auth, checkout)
│   │   ├── context/       # Context API (auth, carrito, toasts)
│   │   ├── pages/         # Paginas publicas y panel de admin
│   │   ├── routes/        # Configuracion de rutas
│   │   ├── test/          # Setup de Vitest
│   │   └── utils/         # Utilidades
│   └── public/
├── server/                # API REST con Express
│   ├── prisma/            # Schema, migraciones y seed
│   ├── tests/             # Tests unitarios y de integracion
│   ├── Dockerfile
│   └── src/
│       ├── config/        # Variables de entorno y Prisma
│       ├── controllers/   # Logica de controladores
│       ├── docs/          # Especificacion OpenAPI
│       ├── middlewares/   # Auth, validacion, errores, uploads
│       ├── routes/        # Definicion de rutas
│       ├── services/      # Logica de negocio (pedidos, pagos, auth...)
│       ├── utils/         # ApiError, logger, correo, almacenamiento de imagenes
│       └── validators/    # Reglas de validacion
├── e2e/                   # Pruebas de extremo a extremo (Playwright)
├── docs/screenshots/      # Capturas del README
├── .github/               # CI y plantilla de pull request
├── docker-compose.yml
├── render.yaml            # Despliegue de la API en Render
├── CONTRIBUTING.md
└── package.json           # Scripts de conveniencia
```

## API Endpoints

Documentacion interactiva (Swagger UI) en `http://localhost:4000/api/docs` y el spec OpenAPI en `/api/docs.json`.
Un test comprueba que el spec cubre todas las rutas reales. En produccion estan apagadas
salvo que definas `ENABLE_DOCS=true` (el `render.yaml` ya lo hace para la demo).

### Salud
- `GET /api/health` — Estado del servicio y de la base de datos

### Autenticacion
- `POST /api/auth/register` — Crear cuenta
- `POST /api/auth/login` — Iniciar sesion
- `GET /api/auth/me` — Perfil del usuario
- `PUT /api/auth/me` — Editar perfil / cambiar contrasena
- `POST /api/auth/forgot-password` — Pedir enlace de recuperacion
- `POST /api/auth/reset-password` — Fijar contrasena con el token del correo

### Productos
- `GET /api/products` — Listar con filtros y paginacion
- `GET /api/products/:id` — Detalle de producto
- `POST /api/products` — Crear (admin)
- `PUT /api/products/:id` — Editar (admin)
- `DELETE /api/products/:id` — Eliminar (admin)

### Categorias
- `GET /api/categories` — Listar todas
- `POST /api/categories` — Crear (admin)
- `PUT /api/categories/:id` — Editar (admin)
- `DELETE /api/categories/:id` — Eliminar (admin)

### Carrito
- `GET /api/cart` — Obtener carrito
- `POST /api/cart` — Agregar producto
- `PUT /api/cart/:itemId` — Actualizar cantidad
- `DELETE /api/cart/:itemId` — Eliminar item

### Pedidos
- `POST /api/orders` — Crear pedido desde carrito
- `GET /api/orders` — Historial de pedidos del usuario autenticado
- `GET /api/orders/all` — Todos los pedidos del sistema (admin)
- `GET /api/orders/stats` — Metricas agregadas para el dashboard (admin)
- `GET /api/orders/:id` — Detalle del pedido
- `POST /api/orders/:id/cancel` — Cancelar pedido, devolver stock y reembolsar si se pago con Stripe
- `PUT /api/orders/:id/status` — Cambiar estado (admin)

### Pagos
- `GET /api/payments/config` — Proveedor activo (`stripe` o `simulated`) y clave publica
- `POST /api/payments/intent` — Crear la intencion de pago del carrito (solo con Stripe)

### Usuarios (admin)
- `GET /api/users` — Listar
- `GET /api/users/:id` — Detalle
- `POST /api/users` — Crear con rol
- `PUT /api/users/:id` — Editar
- `DELETE /api/users/:id` — Eliminar

## Tests

```bash
npm test                 # Backend y frontend
npm run test:server      # Solo backend
npm run test:client      # Solo frontend
npm run test:e2e         # Navegador real (requiere API, cliente y base de datos)
```

Para ver la cobertura, desde `server/` o `client/`: `npm run test:coverage`.

**Backend** (Vitest + Supertest) — los tests de integracion levantan la app de
Express completa y sustituyen el cliente de Prisma por un mock, asi que no
necesitan una base de datos corriendo. Cubren autenticacion, autorizacion por
rol, validadores, cancelacion de pedidos, recuperacion de contrasena, subida de
imagenes y el flujo de pago con Stripe (con el SDK simulado). Ademas, un test
compara la especificacion OpenAPI con las rutas reales de Express.

**Frontend** (Vitest + React Testing Library, entorno jsdom) — cubre las
utilidades, los componentes reutilizables (con tests de accesibilidad del modal)
y las paginas con formularios: registro, perfil, recuperar contrasena y cancelar pedido.

**E2E** (Playwright, carpeta `e2e/`) — recorre la tienda en un navegador real:
catalogo y busqueda, proteccion de rutas, registro, compra completa, cancelacion
con devolucion de stock, cambio de contrasena y panel de administracion. En CI
corre contra PostgreSQL real; en local reutiliza la API y el cliente si ya estan
levantados (`npm run dev:server` y `npm run dev:client`) y se puede usar el
Chrome instalado con `E2E_CHANNEL=chrome`. La primera vez:
`cd e2e && npm install && npx playwright install chromium`.

La CI ejecuta en cada push y pull request a `master`: lint y tests del backend,
validacion del schema de Prisma, lint, tests y build de produccion del frontend, y
las pruebas E2E contra una base de datos PostgreSQL.

## Contribuir

La guia con el flujo de trabajo, convenciones y pruebas esta en [CONTRIBUTING.md](CONTRIBUTING.md).

## Despliegue

El proyecto se despliega en tres piezas:

| Pieza | Servicio | Configuracion |
|-------|----------|---------------|
| Base de datos | Render Postgres o Neon | `render.yaml` |
| API | Render | `render.yaml` |
| Frontend | Vercel | `client/vercel.json` |

**API en Render** — `render.yaml` describe el servicio y la base de datos. El
build ejecuta `prisma generate` y `prisma migrate deploy`, y el health check
apunta a `/api/health`. `JWT_SECRET` se genera solo en el primer despliegue;
`CORS_ORIGIN` hay que definirlo a mano con el dominio final del frontend.

**Frontend en Vercel** — raiz del proyecto `client/`. El rewrite de
`vercel.json` es necesario para que las rutas profundas (`/productos/12`) no
devuelvan 404 al recargar. Define `VITE_API_URL` con la URL de la API mas
`/api`.

Variables de entorno en produccion:

| Variable | Donde | Notas |
|----------|-------|-------|
| `DATABASE_URL` | API | La inyecta Render desde la base de datos |
| `JWT_SECRET` | API | Minimo 32 caracteres |
| `CORS_ORIGIN` | API | Dominio exacto del frontend |
| `NODE_ENV` | API | `production` |
| `VITE_API_URL` | Frontend | Se incrusta en el build, no en runtime |
| `CLIENT_URL` | API | Dominio del frontend, para el enlace del correo de recuperacion |
| `CLOUDINARY_URL` | API | Opcional: imagenes en Cloudinary (ver abajo) |
| `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY` | API | Opcional: pagos con Stripe (ver abajo) |
| `SMTP_URL`, `MAIL_FROM` | API | Opcional: correo de recuperacion de contrasena |

### Pagos con Stripe

Sin configuracion, el checkout usa un **pago simulado** (sin cobro real; es una demo). Para
cobrar con Stripe en modo de prueba, crea una cuenta, copia las claves de
<https://dashboard.stripe.com/test/apikeys> y define en la API `STRIPE_SECRET_KEY`
(`sk_test_...`) y `STRIPE_PUBLISHABLE_KEY` (`pk_test_...`). No hace falta tocar el
frontend: la clave publica se la entrega la API. Tarjeta de prueba: `4242 4242 4242 4242`,
cualquier fecha futura y cualquier CVC. Los precios se cobran en quetzales (GTQ); comprueba
que tu cuenta de Stripe acepte esa moneda.

Como funciona, y por que es seguro:

- **Los datos de la tarjeta nunca llegan a esta API.** El navegador los envia directamente
  a Stripe (Stripe.js, `PaymentElement`). La API solo recibe el id del pago.
- **El importe lo calcula el servidor** a partir del carrito, nunca el cliente.
- **El servidor no se fia del navegador:** antes de crear el pedido consulta el pago a Stripe
  y comprueba que este cobrado, que sea de ese usuario, en GTQ, por el importe del carrito y
  que no este reembolsado.
- **Reembolso automatico** si tras cobrar el pedido no se puede crear (por ejemplo otro cliente
  se lleva las ultimas unidades) y al cancelar un pedido pagado.
- **Idempotente:** cada pago origina como maximo un pedido (`payment_ref` es unico);
  reintentar tras un corte de red devuelve el pedido ya creado en lugar de duplicarlo.
- **Conciliacion de pagos sin pedido:** si alguien paga y cierra el navegador antes de que se
  cree el pedido, un barrido que corre cada 15 minutos mientras la API esta viva reembolsa los
  pagos de la tienda que llevan mas de 30 minutos sin pedido (solo los que ella marco con
  `origen: shopdev`; nunca pagos ajenos ni ya devueltos). Se hace asi y no con un webhook porque
  `payment_intent.succeeded` llega en el mismo instante en que el navegador pide el pedido y no
  puede distinguir una compra en curso de una abandonada.

Limitaciones conocidas: si un reembolso falla, el error se registra con la referencia del pago
(`REEMBOLSO PENDIENTE`) y, al cancelar un pedido, la API responde `reembolsoPendiente: true`;
habria que devolverlo a mano desde el panel de Stripe. La conciliacion mira los ultimos 3 dias y
asume una sola instancia de la API (en varias, cada una haria su propio barrido; el reembolso es
idempotente, asi que no se devuelve dos veces).

### Imagenes de productos

Por defecto las imagenes subidas desde el panel se guardan en el disco local del
servidor (`server/uploads/`). El plan gratuito de Render usa un sistema de archivos
efimero, asi que **se pierden en cada despliegue**. Para evitarlo, define
`CLOUDINARY_URL` (formato `cloudinary://API_KEY:API_SECRET@CLOUD_NAME`, lo muestra el
panel de Cloudinary): las imagenes se suben firmadas a Cloudinary tras validar su
contenido, y en la base de datos se guarda la URL https. Al editar o eliminar un
producto se borra tambien la imagen anterior de Cloudinary.

Los productos del seed no se ven afectados: apuntan a URLs externas.

## Licencia

MIT. Ver [LICENSE](LICENSE).
