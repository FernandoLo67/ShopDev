## Que cambia

<!-- Resume el cambio y el porque, en una o dos frases. -->

## Como se probo

- [ ] `npm run lint:server` y `npm run lint:client`
- [ ] `npm test`
- [ ] Probado en el navegador (si toca la interfaz)
- [ ] `npm run test:e2e` (si toca el flujo de compra o la autenticacion)

## Lista de comprobacion

- [ ] Incluye pruebas para el cambio (y una que falle sin el arreglo, si es un bug)
- [ ] Si cambia la API, `server/src/docs/openapi.js` esta actualizado
- [ ] Si cambia el esquema, incluye su migracion de Prisma
- [ ] Sin secretos ni archivos `.env`
