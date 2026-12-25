// Hex grid decorativo
const colors = ['hex-1','hex-2','hex-3','hex-4','hex-5','hex-6','hex-7','hex-8','hex-9','hex-gold','hex-enemy'];
const weights = [8,8,8,6,5,6,4,3,6,2,1];
const pool = colors.flatMap((c,i) => Array(weights[i]).fill(c));
const grid = document.getElementById('hexGrid');
if (grid) {
  for (let i = 0; i < 49; i++) {
    const d = document.createElement('div');
    d.className = 'hex ' + pool[Math.floor(Math.random() * pool.length)];
    grid.appendChild(d);
  }
}

// Error banner
const params = new URLSearchParams(window.location.search);
const err = params.get('error');
if (err) {
  const msgs = {
    cancelado:   'Has cancelado el acceso con Google.',
    multicuenta: 'Este email ya está registrado con otra cuenta.',
    oauth:       'Error al conectar con Google. Inténtalo de nuevo.',
    otra_sesion: 'Tu sesión se ha cerrado porque la cuenta se ha abierto en otro dispositivo. Solo puede haber una sesión abierta por cuenta.',
  };
  const banner = document.getElementById('errorBanner');
  banner.textContent = msgs[err] || 'Ha ocurrido un error. Inténtalo de nuevo.';
  banner.style.display = 'block';
  setTimeout(() => banner.style.display = 'none', 6000);
}
