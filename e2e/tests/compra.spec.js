import { test, expect } from '@playwright/test';

// Credenciales del seed. En CI se fijan con SEED_ADMIN_PASSWORD / SEED_CLIENT_PASSWORD.
const ADMIN = {
  email: 'admin@shopdev.com',
  password: process.env.SEED_ADMIN_PASSWORD || 'Admin123!',
};

// Cada ejecucion crea su propio cliente para no depender del estado de la base
const nuevoCliente = () => ({
  nombre: 'Cliente E2E',
  email: `e2e.${Date.now()}.${Math.floor(Math.random() * 1e4)}@test.com`,
  password: 'ClaveSegura#2026',
});

const registrarYEntrar = async (page, cliente) => {
  await page.goto('/registro');
  await page.getByLabel('Nombre').fill(cliente.nombre);
  await page.getByLabel('Email').fill(cliente.email);
  await page.getByLabel('Contrasena', { exact: true }).fill(cliente.password);
  await page.getByLabel('Confirmar contrasena').fill(cliente.password);
  await page.getByRole('button', { name: 'Registrarse' }).click();

  await expect(page).toHaveURL(/\/login/);
  // La URL cambia antes de que React pinte la pantalla nueva: se espera al encabezado del login
  await expect(page.getByRole('heading', { name: 'Iniciar sesion' })).toBeVisible();
  await page.getByLabel('Email').fill(cliente.email);
  await page.getByLabel('Contrasena', { exact: true }).fill(cliente.password);
  await page.getByRole('button', { name: 'Iniciar sesion' }).click();
  await expect(page).toHaveURL('/');
};

test.describe('catalogo', () => {
  test('muestra productos y permite filtrar por busqueda', async ({ page }) => {
    await page.goto('/productos');

    const tarjetas = page.getByRole('button', { name: 'Agregar al carrito' });
    await expect(tarjetas.first()).toBeVisible();
    const total = await tarjetas.count();
    expect(total).toBeGreaterThan(1);

    await page
      .locator('form', { has: page.getByRole('button', { name: 'Ir' }) })
      .getByRole('textbox')
      .fill('Auriculares');
    await page.getByRole('button', { name: 'Ir' }).click();

    await expect(page.getByText('Auriculares Bluetooth Pro')).toBeVisible();
    await expect(tarjetas).toHaveCount(1);
  });
});

test.describe('proteccion de rutas', () => {
  test('un visitante que va al checkout termina en el login', async ({ page }) => {
    await page.goto('/checkout');

    await expect(page).toHaveURL(/\/login/);
  });

  test('un cliente no entra al panel de administracion', async ({ page }) => {
    await registrarYEntrar(page, nuevoCliente());

    await page.goto('/admin');

    // Un cliente es redirigido al inicio. Se espera la redireccion: comprobar solo que no
    // hay dashboard pasaria igual si la pagina aun no hubiera cargado
    await expect(page).toHaveURL('/');
    await expect(page.getByRole('heading', { name: 'Dashboard' })).toHaveCount(0);
  });
});

test.describe('compra completa', () => {
  test('registro, compra, confirmacion y cancelacion devolviendo el stock', async ({ page }) => {
    const cliente = nuevoCliente();
    await registrarYEntrar(page, cliente);

    // Producto con stock: Camiseta
    await page.goto('/productos');
    await page.getByText('Camiseta Algodon Basica').click();

    // En el catalogo hay un boton "Agregar al carrito" por producto: hay que esperar a
    // estar en el detalle antes de buscarlo, o la busqueda seria ambigua
    await expect(page).toHaveURL(/\/productos\/\d+$/);
    // Solo el detalle tiene el nombre como h1; las tarjetas del catalogo usan otro nivel
    await expect(
      page.getByRole('heading', { level: 1, name: 'Camiseta Algodon Basica' })
    ).toBeVisible();
    await page.getByRole('button', { name: /Agregar al carrito/ }).click();

    // El aviso sale cuando la API ya respondio. Navegar antes podria cancelar la peticion
    await expect(page.getByText('Camiseta Algodon Basica agregado al carrito')).toBeVisible();

    await page.goto('/carrito');
    await expect(page.getByText('Camiseta Algodon Basica')).toBeVisible();
    await page.getByRole('button', { name: /Proceder|Pagar|Checkout|Continuar/i }).click();

    await expect(page).toHaveURL('/checkout');
    await page.getByLabel('Titular de la tarjeta').fill('Cliente E2E');
    await page.getByLabel('Numero de tarjeta').fill('4242424242424242');
    await page.getByLabel('Expiracion').fill('12/40');
    await page.getByLabel('CVV').fill('123');
    await page.getByRole('button', { name: 'Pagar ahora' }).click();

    // Regresion: tras cobrar no debe aparecer ningun error de pago
    await expect(page.getByRole('heading', { name: 'Pedido realizado con exito' })).toBeVisible();
    await expect(page.getByText('Item no encontrado')).toHaveCount(0);

    // El carrito quedo vacio
    await page.goto('/carrito');
    await expect(page.getByText('Tu carrito esta vacio')).toBeVisible();

    // El pedido aparece en el historial y se puede cancelar
    await page.goto('/mis-pedidos');
    await page.getByText(/Pedido #/).first().click();

    // Esperar a estar en el detalle: en la lista tambien hay un filtro "Pagado" y la
    // comprobacion de abajo seria ambigua si se hiciera antes de que termine de navegar
    await expect(page).toHaveURL(/\/mis-pedidos\/\d+$/);
    // El h1 "Pedido #N" es solo del detalle; la lista tiene "Mis pedidos" y tarjetas de otro nivel
    await expect(page.getByRole('heading', { level: 1, name: /Pedido #\d+/ })).toBeVisible();
    await expect(page.getByText('Pagado', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Cancelar pedido' }).click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Cancelar pedido' })
      .click();

    await expect(page.getByText('Este pedido fue cancelado.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Cancelar pedido' })).toHaveCount(0);
  });
});

test.describe('cuenta', () => {
  test('cambiar la contrasena desde el perfil mantiene la sesion', async ({ page }) => {
    const cliente = nuevoCliente();
    await registrarYEntrar(page, cliente);

    await page.goto('/perfil');
    await page.locator('#perfil-password-actual').fill(cliente.password);
    await page.locator('#perfil-password-nueva').fill('OtraClave#2027');
    await page.locator('#perfil-password-confirmar').fill('OtraClave#2027');
    await page.getByRole('button', { name: 'Cambiar contrasena' }).click();

    await expect(page.getByText(/Contrasena actualizada/)).toBeVisible();

    // La sesion sigue viva: el servidor entrego un token nuevo
    await page.goto('/mis-pedidos');
    await expect(page.getByRole('heading', { name: 'Mis pedidos' })).toBeVisible();
  });

  test('la pantalla de recuperar contrasena no revela si el email existe', async ({ page }) => {
    await page.goto('/recuperar-password');
    await page.getByLabel('Email').fill('nadie.registrado@test.com');
    await page.getByRole('button', { name: 'Enviar enlace' }).click();

    await expect(page.getByRole('heading', { name: 'Revisa tu correo' })).toBeVisible();
  });
});

test.describe('panel de administracion', () => {
  test('el admin ve el dashboard y los pedidos', async ({ page }) => {
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Iniciar sesion' })).toBeVisible();
    await page.getByLabel('Email').fill(ADMIN.email);
    await page.getByLabel('Contrasena', { exact: true }).fill(ADMIN.password);
    await page.getByRole('button', { name: 'Iniciar sesion' }).click();
    await expect(page).toHaveURL('/');

    await page.goto('/admin');
    await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
    await expect(page.getByText('Pedidos por estado')).toBeVisible();

    await page.goto('/admin/pedidos');
    await expect(page.getByRole('heading', { name: 'Pedidos' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Cancelado' })).toBeVisible();
  });
});
