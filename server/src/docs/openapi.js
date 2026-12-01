// Especificacion OpenAPI 3 de la API. Se escribe a mano y un test
// (tests/unit/openapi.test.js) comprueba que cubre todas las rutas de Express,
// para que no se desfase del codigo.

const ref = (name) => ({ $ref: `#/components/schemas/${name}` });

const json = (schema) => ({ 'application/json': { schema } });

const envelope = (dataSchema) => ({
  type: 'object',
  properties: { status: { type: 'string', example: 'success' }, data: dataSchema },
});

const list = (itemSchema) => ({
  type: 'object',
  properties: {
    status: { type: 'string', example: 'success' },
    data: { type: 'array', items: itemSchema },
    pagination: ref('Pagination'),
  },
});

const ok = (description, schema) => ({
  description,
  ...(schema ? { content: json(schema) } : {}),
});

const errorResponse = (description) => ({ description, content: json(ref('Error')) });

const R400 = errorResponse('Datos invalidos');
const R401 = errorResponse('Sin token, token invalido o sesion cerrada');
const R403 = errorResponse('Requiere rol ADMIN');
const R404 = errorResponse('No encontrado');
const R409 = errorResponse('Conflicto con el estado actual');

const auth = [{ bearerAuth: [] }];

const idParam = (name = 'id') => ({
  name,
  in: 'path',
  required: true,
  schema: { type: 'integer', minimum: 1 },
});

const pageParams = (maxLimit) => [
  { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 } },
  {
    name: 'limit',
    in: 'query',
    schema: { type: 'integer', minimum: 1, maximum: maxLimit, default: 10 },
  },
];

const body = (schema) => ({ required: true, content: json(schema) });

const productForm = (required) => ({
  required: true,
  content: {
    'multipart/form-data': {
      schema: {
        type: 'object',
        required,
        properties: {
          nombre: { type: 'string', maxLength: 200 },
          descripcion: { type: 'string' },
          precio: { type: 'number', minimum: 0, description: 'En quetzales (GTQ)' },
          stock: { type: 'integer', minimum: 0 },
          categoryId: { type: 'integer' },
          imagen: {
            type: 'string',
            format: 'binary',
            description: 'JPEG, PNG o WebP de hasta 2 MB. Se valida el contenido real del archivo',
          },
        },
      },
    },
  },
});

export const openapi = {
  openapi: '3.0.3',
  info: {
    title: 'ShopDev API',
    version: '1.0.0',
    description:
      'API REST de la tienda. Las respuestas correctas tienen la forma `{ status: "success", data }` y los errores `{ status: "error", message, details }`.',
    license: { name: 'MIT' },
  },
  servers: [{ url: '/api', description: 'Servidor actual' }],
  tags: [
    { name: 'Salud' },
    { name: 'Auth' },
    { name: 'Productos' },
    { name: 'Categorias' },
    { name: 'Carrito' },
    { name: 'Pedidos' },
    { name: 'Pagos', description: 'Pagos con Stripe (opcional)' },
    { name: 'Usuarios', description: 'Solo administradores' },
  ],
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    },
    schemas: {
      Error: {
        type: 'object',
        properties: {
          status: { type: 'string', example: 'error' },
          message: { type: 'string' },
          details: { nullable: true },
        },
      },
      Pagination: {
        type: 'object',
        properties: {
          page: { type: 'integer' },
          limit: { type: 'integer' },
          total: { type: 'integer' },
          totalPages: { type: 'integer' },
        },
      },
      User: {
        type: 'object',
        properties: {
          id: { type: 'integer' },
          nombre: { type: 'string' },
          email: { type: 'string', format: 'email' },
          rol: { type: 'string', enum: ['CLIENTE', 'ADMIN'] },
          createdAt: { type: 'string', format: 'date-time' },
        },
      },
      AuthResult: {
        type: 'object',
        properties: { user: ref('User'), token: { type: 'string' } },
      },
      Category: {
        type: 'object',
        properties: {
          id: { type: 'integer' },
          nombre: { type: 'string' },
          slug: { type: 'string' },
          imagen: { type: 'string', nullable: true },
        },
      },
      Product: {
        type: 'object',
        properties: {
          id: { type: 'integer' },
          nombre: { type: 'string' },
          descripcion: { type: 'string' },
          precio: { type: 'string', example: '149.00', description: 'En quetzales (GTQ)' },
          stock: { type: 'integer' },
          imagenUrl: { type: 'string', nullable: true },
          categoryId: { type: 'integer' },
          category: ref('Category'),
        },
      },
      CartItem: {
        type: 'object',
        properties: {
          id: { type: 'integer' },
          productId: { type: 'integer' },
          cantidad: { type: 'integer' },
          product: ref('Product'),
        },
      },
      OrderStatus: {
        type: 'string',
        enum: ['PENDIENTE', 'PAGADO', 'ENVIADO', 'CANCELADO'],
      },
      OrderItem: {
        type: 'object',
        properties: {
          id: { type: 'integer' },
          productId: { type: 'integer' },
          cantidad: { type: 'integer' },
          precioUnitario: { type: 'string' },
          product: { type: 'object' },
        },
      },
      Order: {
        type: 'object',
        properties: {
          id: { type: 'integer' },
          userId: { type: 'integer' },
          total: { type: 'string' },
          estado: ref('OrderStatus'),
          createdAt: { type: 'string', format: 'date-time' },
          items: { type: 'array', items: ref('OrderItem') },
        },
      },
      Payment: {
        type: 'object',
        required: ['numeroTarjeta', 'expiracion', 'cvv', 'titular'],
        description:
          'Solo en modo simulado (sin Stripe): no se contacta ninguna pasarela y la tarjeta no se guarda',
        properties: {
          numeroTarjeta: { type: 'string', example: '4242424242424242' },
          expiracion: { type: 'string', example: '12/30', description: 'MM/YY, no vencida' },
          cvv: { type: 'string', example: '123' },
          titular: { type: 'string' },
        },
      },
    },
  },
  paths: {
    '/health': {
      get: {
        tags: ['Salud'],
        summary: 'Estado del servicio y de la base de datos',
        responses: { 200: ok('Todo en orden'), 503: ok('Base de datos sin conexion') },
      },
    },

    '/auth/register': {
      post: {
        tags: ['Auth'],
        summary: 'Crear una cuenta de cliente',
        requestBody: body({
          type: 'object',
          required: ['nombre', 'email', 'password'],
          properties: {
            nombre: { type: 'string', maxLength: 100 },
            email: { type: 'string', format: 'email' },
            password: { type: 'string', minLength: 8, maxLength: 72 },
          },
        }),
        responses: { 201: ok('Cuenta creada', envelope(ref('AuthResult'))), 400: R400, 409: R409 },
      },
    },
    '/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'Iniciar sesion',
        requestBody: body({
          type: 'object',
          required: ['email', 'password'],
          properties: { email: { type: 'string' }, password: { type: 'string' } },
        }),
        responses: { 200: ok('Sesion iniciada', envelope(ref('AuthResult'))), 400: R400, 401: R401 },
      },
    },
    '/auth/me': {
      get: {
        tags: ['Auth'],
        summary: 'Perfil del usuario autenticado',
        security: auth,
        responses: { 200: ok('Perfil', envelope(ref('User'))), 401: R401 },
      },
      put: {
        tags: ['Auth'],
        summary: 'Editar el perfil',
        description:
          'Cambiar el email o la contrasena exige `currentPassword`. Al cambiar la contrasena se cierran las demas sesiones y la respuesta trae un token nuevo.',
        security: auth,
        requestBody: body({
          type: 'object',
          properties: {
            nombre: { type: 'string' },
            email: { type: 'string', format: 'email' },
            currentPassword: { type: 'string' },
            newPassword: { type: 'string', minLength: 8, maxLength: 72 },
          },
        }),
        responses: {
          200: ok('Perfil actualizado', envelope(ref('AuthResult'))),
          400: R400,
          401: R401,
          409: R409,
        },
      },
    },
    '/auth/forgot-password': {
      post: {
        tags: ['Auth'],
        summary: 'Pedir un enlace de recuperacion de contrasena',
        description:
          'Responde igual exista o no la cuenta, para no revelar quien esta registrado. El enlace vale 1 hora y es de un solo uso.',
        requestBody: body({
          type: 'object',
          required: ['email'],
          properties: { email: { type: 'string', format: 'email' } },
        }),
        responses: { 200: ok('Solicitud aceptada'), 400: R400 },
      },
    },
    '/auth/reset-password': {
      post: {
        tags: ['Auth'],
        summary: 'Fijar una contrasena nueva con el token recibido por correo',
        requestBody: body({
          type: 'object',
          required: ['token', 'password'],
          properties: {
            token: { type: 'string', description: '64 caracteres hexadecimales' },
            password: { type: 'string', minLength: 8, maxLength: 72 },
          },
        }),
        responses: { 200: ok('Contrasena actualizada'), 400: R400 },
      },
    },

    '/products': {
      get: {
        tags: ['Productos'],
        summary: 'Listar productos con filtros y paginacion',
        parameters: [
          ...pageParams(100),
          { name: 'category', in: 'query', schema: { type: 'string' }, description: 'Slug de la categoria' },
          { name: 'search', in: 'query', schema: { type: 'string', maxLength: 100 } },
          { name: 'minPrice', in: 'query', schema: { type: 'number' } },
          { name: 'maxPrice', in: 'query', schema: { type: 'number' } },
        ],
        responses: { 200: ok('Productos', list(ref('Product'))), 400: R400 },
      },
      post: {
        tags: ['Productos'],
        summary: 'Crear un producto (con imagen opcional)',
        security: auth,
        requestBody: productForm(['nombre', 'descripcion', 'precio', 'categoryId']),
        responses: {
          201: ok('Producto creado', envelope(ref('Product'))),
          400: R400,
          401: R401,
          403: R403,
        },
      },
    },
    '/products/{id}': {
      get: {
        tags: ['Productos'],
        summary: 'Detalle de un producto',
        parameters: [idParam()],
        responses: { 200: ok('Producto', envelope(ref('Product'))), 404: R404 },
      },
      put: {
        tags: ['Productos'],
        summary: 'Editar un producto',
        security: auth,
        parameters: [idParam()],
        requestBody: productForm([]),
        responses: {
          200: ok('Producto actualizado', envelope(ref('Product'))),
          400: R400,
          401: R401,
          403: R403,
          404: R404,
        },
      },
      delete: {
        tags: ['Productos'],
        summary: 'Eliminar un producto',
        security: auth,
        parameters: [idParam()],
        responses: { 204: ok('Eliminado'), 401: R401, 403: R403, 404: R404, 409: R409 },
      },
    },

    '/categories': {
      get: {
        tags: ['Categorias'],
        summary: 'Listar categorias',
        responses: { 200: ok('Categorias', envelope({ type: 'array', items: ref('Category') })) },
      },
      post: {
        tags: ['Categorias'],
        summary: 'Crear una categoria',
        security: auth,
        requestBody: body({
          type: 'object',
          required: ['nombre'],
          properties: { nombre: { type: 'string' }, imagen: { type: 'string' } },
        }),
        responses: {
          201: ok('Categoria creada', envelope(ref('Category'))),
          400: R400,
          401: R401,
          403: R403,
          409: R409,
        },
      },
    },
    '/categories/{id}': {
      put: {
        tags: ['Categorias'],
        summary: 'Editar una categoria',
        security: auth,
        parameters: [idParam()],
        requestBody: body({
          type: 'object',
          properties: { nombre: { type: 'string' }, imagen: { type: 'string' } },
        }),
        responses: {
          200: ok('Categoria actualizada', envelope(ref('Category'))),
          400: R400,
          401: R401,
          403: R403,
          404: R404,
          409: R409,
        },
      },
      delete: {
        tags: ['Categorias'],
        summary: 'Eliminar una categoria (falla si tiene productos)',
        security: auth,
        parameters: [idParam()],
        responses: { 204: ok('Eliminada'), 401: R401, 403: R403, 404: R404, 409: R409 },
      },
    },

    '/cart': {
      get: {
        tags: ['Carrito'],
        summary: 'Carrito del usuario autenticado',
        security: auth,
        responses: { 200: ok('Carrito'), 401: R401 },
      },
      post: {
        tags: ['Carrito'],
        summary: 'Agregar un producto al carrito',
        security: auth,
        requestBody: body({
          type: 'object',
          required: ['productId'],
          properties: {
            productId: { type: 'integer' },
            cantidad: { type: 'integer', minimum: 1, default: 1 },
          },
        }),
        responses: { 201: ok('Producto agregado'), 400: R400, 401: R401, 404: R404 },
      },
    },
    '/cart/{id}': {
      put: {
        tags: ['Carrito'],
        summary: 'Cambiar la cantidad de una linea del carrito',
        security: auth,
        parameters: [idParam()],
        requestBody: body({
          type: 'object',
          required: ['cantidad'],
          properties: { cantidad: { type: 'integer', minimum: 1 } },
        }),
        responses: { 200: ok('Linea actualizada'), 400: R400, 401: R401, 404: R404 },
      },
      delete: {
        tags: ['Carrito'],
        summary: 'Quitar una linea del carrito',
        security: auth,
        parameters: [idParam()],
        responses: { 204: ok('Eliminada'), 401: R401, 404: R404 },
      },
    },

    '/orders': {
      get: {
        tags: ['Pedidos'],
        summary: 'Historial de pedidos del usuario autenticado',
        security: auth,
        parameters: [
          ...pageParams(50),
          { name: 'estado', in: 'query', schema: ref('OrderStatus') },
        ],
        responses: { 200: ok('Pedidos', list(ref('Order'))), 401: R401 },
      },
      post: {
        tags: ['Pedidos'],
        summary: 'Crear un pedido con el contenido del carrito',
        description:
          'Valida el stock y lo descuenta en una transaccion. Sin Stripe se envia `payment` (pago simulado); con Stripe se envia `paymentIntentId` y el servidor verifica el cobro consultando a Stripe. Si el pedido no se puede crear despues de cobrar (por ejemplo otro cliente se llevo las ultimas unidades), el pago se reembolsa y responde 409. Reintentar con el mismo `paymentIntentId` devuelve el pedido ya creado.',
        security: auth,
        requestBody: body({
          type: 'object',
          properties: {
            payment: ref('Payment'),
            paymentIntentId: { type: 'string', example: 'pi_3Abc123def456' },
          },
        }),
        responses: {
          201: ok('Pedido creado', envelope(ref('Order'))),
          400: R400,
          401: R401,
          402: errorResponse('El pago no se completo (Stripe)'),
          403: errorResponse('El pago no pertenece a esta cuenta'),
          409: R409,
        },
      },
    },
    '/orders/all': {
      get: {
        tags: ['Pedidos'],
        summary: 'Todos los pedidos del sistema',
        security: auth,
        parameters: [
          ...pageParams(50),
          { name: 'estado', in: 'query', schema: ref('OrderStatus') },
          { name: 'userId', in: 'query', schema: { type: 'integer' } },
        ],
        responses: { 200: ok('Pedidos', list(ref('Order'))), 401: R401, 403: R403 },
      },
    },
    '/orders/stats': {
      get: {
        tags: ['Pedidos'],
        summary: 'Metricas del dashboard (los ingresos excluyen pedidos cancelados)',
        security: auth,
        responses: { 200: ok('Metricas'), 401: R401, 403: R403 },
      },
    },
    '/orders/{id}': {
      get: {
        tags: ['Pedidos'],
        summary: 'Detalle de un pedido (el dueno o un admin)',
        security: auth,
        parameters: [idParam()],
        responses: { 200: ok('Pedido', envelope(ref('Order'))), 401: R401, 404: R404 },
      },
    },
    '/orders/{id}/cancel': {
      post: {
        tags: ['Pedidos'],
        summary: 'Cancelar un pedido y devolver el stock',
        description:
          'Solo mientras el estado sea PENDIENTE o PAGADO. El dueno o un admin. Cancelar dos veces no devuelve el stock dos veces. Si el pedido se pago con Stripe se reembolsa; si el reembolso falla el pedido queda cancelado y la respuesta trae `reembolsoPendiente: true`.',
        security: auth,
        parameters: [idParam()],
        responses: { 200: ok('Pedido cancelado', envelope(ref('Order'))), 401: R401, 404: R404, 409: R409 },
      },
    },
    '/orders/{id}/status': {
      put: {
        tags: ['Pedidos'],
        summary: 'Avanzar el estado de un pedido (PENDIENTE a PAGADO a ENVIADO)',
        security: auth,
        parameters: [idParam()],
        requestBody: body({
          type: 'object',
          required: ['estado'],
          properties: { estado: { type: 'string', enum: ['PENDIENTE', 'PAGADO', 'ENVIADO'] } },
        }),
        responses: {
          200: ok('Pedido actualizado', envelope(ref('Order'))),
          400: R400,
          401: R401,
          403: R403,
          404: R404,
        },
      },
    },

    '/payments/config': {
      get: {
        tags: ['Pagos'],
        summary: 'Proveedor de pago activo y clave publica de Stripe',
        description: 'Devuelve `provider: "stripe"` con la clave publicable, o `"simulated"` si Stripe no esta configurado.',
        responses: { 200: ok('Configuracion de pago') },
      },
    },
    '/payments/intent': {
      post: {
        tags: ['Pagos'],
        summary: 'Crear la intencion de pago del carrito actual (solo con Stripe)',
        description: 'El importe lo calcula el servidor a partir del carrito, en centavos de quetzal. Devuelve el `clientSecret` que usa Stripe.js en el navegador.',
        security: auth,
        responses: {
          200: ok('Intencion creada'),
          400: R400,
          401: R401,
          409: R409,
          502: errorResponse('Stripe no respondio'),
        },
      },
    },

    '/users': {
      get: {
        tags: ['Usuarios'],
        summary: 'Listar usuarios',
        security: auth,
        parameters: pageParams(100),
        responses: { 200: ok('Usuarios', list(ref('User'))), 401: R401, 403: R403 },
      },
      post: {
        tags: ['Usuarios'],
        summary: 'Crear un usuario con rol',
        security: auth,
        requestBody: body({
          type: 'object',
          required: ['nombre', 'email', 'password'],
          properties: {
            nombre: { type: 'string' },
            email: { type: 'string' },
            password: { type: 'string', minLength: 8 },
            rol: { type: 'string', enum: ['CLIENTE', 'ADMIN'] },
          },
        }),
        responses: { 201: ok('Usuario creado', envelope(ref('User'))), 400: R400, 401: R401, 403: R403, 409: R409 },
      },
    },
    '/users/{id}': {
      get: {
        tags: ['Usuarios'],
        summary: 'Detalle de un usuario',
        security: auth,
        parameters: [idParam()],
        responses: { 200: ok('Usuario', envelope(ref('User'))), 401: R401, 403: R403, 404: R404 },
      },
      put: {
        tags: ['Usuarios'],
        summary: 'Editar un usuario (no se puede cambiar el rol propio)',
        security: auth,
        parameters: [idParam()],
        requestBody: body({
          type: 'object',
          properties: {
            nombre: { type: 'string' },
            email: { type: 'string' },
            password: { type: 'string', minLength: 8 },
            rol: { type: 'string', enum: ['CLIENTE', 'ADMIN'] },
          },
        }),
        responses: {
          200: ok('Usuario actualizado', envelope(ref('User'))),
          400: R400,
          401: R401,
          403: R403,
          404: R404,
          409: R409,
        },
      },
      delete: {
        tags: ['Usuarios'],
        summary: 'Eliminar un usuario (no a uno mismo)',
        security: auth,
        parameters: [idParam()],
        responses: { 204: ok('Eliminado'), 400: R400, 401: R401, 403: R403, 404: R404 },
      },
    },
  },
};
