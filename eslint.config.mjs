// Misma regla de nombres que api/eslint.config.mjs, para la web (app/www) y la demo. Se lanza con `npm run lint:web --prefix api`.
const reglas = { 'id-length': ['error', { min: 3, exceptions: ['id'], properties: 'never' }] };

export default [
  { ignores: ['**/node_modules/**', 'app/www/vendor/**', 'app/android/**', 'api/**'] },
  { files: ['app/www/**/*.js'], languageOptions: { ecmaVersion: 'latest', sourceType: 'script' }, rules: reglas },
  { files: ['demo-vercel/**/*.{js,mjs}'], languageOptions: { ecmaVersion: 'latest', sourceType: 'module' }, rules: reglas },
];
