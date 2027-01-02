// Comandos de administración de Jornix (se ejecutan en el servidor, nunca desde la web):
//   node dist/src/cli.js crear-superadmin <email> "<Nombre completo>"
//   node dist/src/cli.js restablecer-2fa <email>
import 'reflect-metadata';
import { randomBytes } from 'node:crypto';
import { BaseDatos } from './bd.service.js';
import { cifrarContrasena } from './acceso/contrasenas.js';
import { sha256, tokenAleatorio } from './acceso/sesiones.service.js';
import { urlWeb } from './correo.service.js';

const [comando, email, nombre] = process.argv.slice(2);
const AYUDA = 'Uso:\n  crear-superadmin <email> "<Nombre completo>"\n  restablecer-2fa <email>';

async function enlaceParaElegirContrasena(baseDatos: BaseDatos, usuarioId: string) {
  const token = tokenAleatorio();
  await baseDatos.consulta('update restablecimientos set usado_en = now() where usuario_id = $1 and usado_en is null', [usuarioId]);
  await baseDatos.consulta(`insert into restablecimientos (usuario_id, token_hash, caduca_en) values ($1, $2, now() + interval '24 hours')`, [usuarioId, sha256(token)]);
  return `${urlWeb()}/?restablecer=${token}`;
}

const baseDatosComando = new BaseDatos();
try {
  await baseDatosComando.onModuleInit(); // aplica las migraciones pendientes
  if (comando === 'crear-superadmin' && email && nombre) {
    const correo = email.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(correo)) throw new Error('Email no válido');
    let usuario = await baseDatosComando.una('select id, rol from usuarios where lower(email) = $1', [correo]);
    if (usuario && usuario.rol !== 'superadmin') throw new Error('Ese email ya pertenece a un usuario de un cliente');
    if (!usuario) {
      const plataforma = (await baseDatosComando.una('select id from empresas where es_plataforma'))
        ?? (await baseDatosComando.una(`insert into empresas (nombre, es_plataforma, estado, plan, prueba_hasta) values ('Plataforma Jornix', true, 'activa', 'empresa', null) returning id`));
      // Contraseña imposible de adivinar: la persona elige la suya con el enlace de abajo
      const hash = await cifrarContrasena(randomBytes(48).toString('base64'));
      usuario = await baseDatosComando.una(
        `insert into usuarios (empresa_id, email, hash_contrasena, nombre_completo, rol) values ($1, $2, $3, $4, 'superadmin') returning id, rol`,
        [plataforma.id, correo, hash, nombre.trim()]);
      console.log(`Superadmin creado: ${correo}`);
    } else {
      console.log(`El superadmin ${correo} ya existía: se genera un enlace nuevo para elegir contraseña.`);
    }
    await baseDatosComando.consulta('update usuarios set debe_cambiar_contrasena = false where id = $1', [usuario.id]);
    console.log(`\nElige tu contraseña (12 o más caracteres) en este enlace, válido 24 horas y de un solo uso:\n\n  ${await enlaceParaElegirContrasena(baseDatosComando, usuario.id)}\n`);
    console.log('Al entrar tendrás que configurar el autenticador (es obligatorio).');
  } else if (comando === 'restablecer-2fa' && email) {
    const usuario = await baseDatosComando.una(`update usuarios set totp_activo = false, totp_secreto = null, totp_ultimo_paso = null where lower(email) = $1 and rol = 'superadmin' returning id`, [email.trim().toLowerCase()]);
    if (!usuario) throw new Error('No hay ningún superadmin con ese email');
    await baseDatosComando.consulta('delete from codigos_recuperacion where usuario_id = $1', [usuario.id]);
    await baseDatosComando.consulta('delete from dispositivos_confianza where usuario_id = $1', [usuario.id]);
    await baseDatosComando.consulta('update sesiones set revocada_en = now() where usuario_id = $1 and revocada_en is null', [usuario.id]);
    console.log('Autenticador quitado y sesiones cerradas. Al entrar tendrás que configurarlo de nuevo.');
  } else {
    console.log(AYUDA);
    process.exitCode = 1;
  }
} catch (error) {
  console.error('Error:', (error as Error).message);
  process.exitCode = 1;
} finally {
  await baseDatosComando.onModuleDestroy();
}
