const API_URL = '';
const form = document.getElementById('login-form');
const loginButton = document.getElementById('login-button');
const alertEl = document.getElementById('alert');

form.addEventListener('submit', async (e) => {
  e.preventDefault();

  const username = document.getElementById('username').value;
  const password = document.getElementById('password').value;

  if (!username || !password) {
    showAlert('error', 'Por favor completa todos los campos');
    return;
  }

  try {
    loginButton.disabled = true;
    loginButton.textContent = 'Iniciando sesión...';

    const response = await fetch(`${API_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ username, password })
    });

    const data = await response.json();

    if (data.success) {
      localStorage.setItem('user', JSON.stringify(data.user));
      showAlert('success', `¡Bienvenido, ${data.user.display_name || data.user.username}!`);

      try {
        const capitalResponse = await fetch(`${API_URL}/api/game/capital`, { credentials: 'include' });
        const capitalData = await capitalResponse.json();
        if (capitalData.success && capitalData.h3_index) {
          localStorage.setItem('capitalH3', capitalData.h3_index);
        }
      } catch (err) { /* ignorar */ }

      setTimeout(() => { window.location.href = '/map'; }, 1000);
    } else {
      showAlert('error', data.message || 'Error al iniciar sesión');
      loginButton.disabled = false;
      loginButton.textContent = 'Iniciar Sesión';
    }
  } catch (error) {
    showAlert('error', 'Error de conexión con el servidor');
    loginButton.disabled = false;
    loginButton.textContent = 'Iniciar Sesión';
  }
});

function showAlert(type, message) {
  alertEl.className = `alert ${type} show`;
  alertEl.textContent = message;
  setTimeout(() => alertEl.classList.remove('show'), type === 'success' ? 3000 : 5000);
}

window.addEventListener('load', async () => {
  try {
    const response = await fetch(`${API_URL}/api/auth/me`, { credentials: 'include' });
    const data = await response.json();
    if (data.success) window.location.replace('/map');
  } catch (e) { /* no hay sesión */ }
});
