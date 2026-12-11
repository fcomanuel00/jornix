// Configuración de Jornix.
// API_URL: '/api' si la web la sirve la propia API (mismo dominio).
// En la app Android se sustituye por la URL pública de la API al compilar (ver .github/workflows/android.yml).
window.APP_CONFIG = {
  API_URL: '/api',
  APP_URL: '', // URL pública de la web, para los enlaces de invitación (vacío = la actual)
};
