// Prepara la demo de Vercel: compila la API y copia la web y las migraciones junto a la función.
// Se ejecuta en el build de Vercel (raíz del proyecto = demo-vercel/).
import { execSync } from 'node:child_process';
import { cpSync, rmSync, mkdirSync } from 'node:fs';

const ejecutar = (orden, cwd) => execSync(orden, { cwd, stdio: 'inherit' });
ejecutar('npm ci', '../api');
ejecutar('npm run build', '../api');

rmSync('servidor', { recursive: true, force: true });
rmSync('public', { recursive: true, force: true });
mkdirSync('servidor', { recursive: true });
cpSync('../api/dist', 'servidor/dist', { recursive: true });
cpSync('../api/migraciones', 'servidor/migraciones', { recursive: true });
cpSync('../app/www', 'public', { recursive: true });
console.log('Demo preparada: servidor/ (API) y public/ (web)');
