const API_URL = '';

// Mostrar error si viene de un redirect OAuth
window.addEventListener('load', async () => {
  const params = new URLSearchParams(window.location.search);
  const error = params.get('error');

  if (error) {
    const messages = {
      multicuenta: 'Ya existe una cuenta registrada con ese correo de Google.',
      cancelado:   'Inicio de sesión cancelado.',
      oauth:       'Error al conectar con Google. Inténtalo de nuevo.'
    };
    const el = document.getElementById('error-msg');
    el.textContent = messages[error] || 'Error al iniciar sesión.';
    el.classList.add('show');
  }

  // Redirigir si ya hay sesión activa
  try {
    const response = await fetch(`${API_URL}/api/auth/me`, { credentials: 'include' });
    const data = await response.json();
    if (data.success) window.location.replace('/');
  } catch (e) { /* no hay sesión */ }
});
