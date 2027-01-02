// Función de Vercel: arranca la API NestJS una vez por instancia y le pasa cada petición.
import { crearApp } from '../servidor/dist/src/main.js';

let aplicacion;
async function iniciar() {
  const app = await crearApp();
  await app.init();
  return app.getHttpAdapter().getInstance();
}

export default async function manejador(req, res) {
  aplicacion ??= iniciar().catch((error) => { aplicacion = undefined; throw error; });
  return (await aplicacion)(req, res);
}
