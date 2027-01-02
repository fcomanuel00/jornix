// Regla de estilo de Jornix: nada de nombres de una o dos letras (única excepción: id).
// `properties: "never"` deja fuera las claves de objeto: muchas son el contrato de la API v1 (ok, qr, ms, q…).
import tseslint from 'typescript-eslint';

export default [
  { ignores: ['dist/**', 'node_modules/**'] },
  {
    files: ['**/*.ts'],
    languageOptions: { parser: tseslint.parser },
    rules: { 'id-length': ['error', { min: 3, exceptions: ['id'], properties: 'never' }] },
  },
];
