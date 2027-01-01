const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '.env') });
const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const pool = require('./db');

const { CONFIG, loadGameConfig } = require('./src/config');
const { initializeLogger, logGameEvent, Logger } = require('./src/utils/logger');
const { startTimeEngine } = require('./src/logic/turn_engine');
const { loadGeoCultureCache } = require('./src/services/PlayerService');
const { loadAuditFlag } = require('./src/middleware/auditLogger');
const SuspicionDetector = require('./src/services/SuspicionDetector');

const economy = require('./src/logic/economy');
const territory = require('./src/logic/territory');
const infrastructure = require('./src/logic/infrastructure');
const discovery = require('./src/logic/discovery');
const conquest = require('./src/logic/conquest');

// --- SANITY CHECK: ENVIRONMENT VARIABLES ---
console.log('--- Environment Variable Check ---');
console.log(`GEMINI_API_KEY present: ${process.env.GEMINI_API_KEY ? "SÍ" : "NO"}`);
console.log(`OPENAI_API_KEY present: ${process.env.OPENAI_API_KEY ? "SÍ" : "NO"}`);
console.log('---------------------------------');

const app = express();

// Proxy hops in front of Express, so req.ip is the player's address and not nginx's.
// Production: Caddy -> nginx -> backend (2 hops). Development: nginx -> backend (1 hop).
// Only correct while the backend port is not reachable from outside the Docker network.
const TRUST_PROXY_HOPS = Number(process.env.TRUST_PROXY_HOPS ?? (process.env.NODE_ENV === 'production' ? 2 : 1));
app.set('trust proxy', TRUST_PROXY_HOPS);
const PORT = process.env.PORT || 3000;

// Initialize Logger
initializeLogger();

// Orígenes CORS permitidos: configurables desde el entorno para soportar
// tanto el servidor Vite de desarrollo (5173) como el contenedor Docker (8080).
const ALLOWED_ORIGINS = (process.env.CORS_ORIGINS || 'http://localhost:5173')
    .split(',')
    .map(o => o.trim());

// Middleware
app.use(cors({
    origin: (origin, callback) => {
        // Sin origin = petición same-origin, Postman o curl → permitir
        if (!origin || ALLOWED_ORIGINS.includes(origin)) return callback(null, true);
        callback(new Error(`CORS: origen no permitido: ${origin}`));
    },
    credentials: true,
}));
app.use(express.json());
app.use(cookieParser()); // Parse cookies for JWT extraction

// Serve static files (map-inspector.html and other debug tools)
app.use(express.static(path.join(__dirname, 'public')));

// Serve bug report images
const bugReportsDir = path.join(__dirname, 'uploads/bug-reports');
const fs = require('fs');
if (!fs.existsSync(bugReportsDir)) fs.mkdirSync(bugReportsDir, { recursive: true });
app.use('/uploads/bug-reports', express.static(bugReportsDir, {
    maxAge: '7d',
    setHeaders: (res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Content-Disposition', 'inline');
    }
}));

// Serve player avatars (dev: Express serves; prod: Nginx serves directly from shared volume)
const avatarsDir = process.env.AVATARS_DIR || path.join(__dirname, 'uploads/avatars');
if (!fs.existsSync(avatarsDir)) fs.mkdirSync(avatarsDir, { recursive: true });
app.use('/avatars', express.static(avatarsDir, {
    maxAge: '1d',
    setHeaders: (res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Content-Disposition', 'inline');
    }
}));

// Serve generated H3 tiles
const tilesDir = path.join(__dirname, 'tiles');

// Metadata ANTES del static para evitar que express.static intercepte /tiles/meta
app.get('/tiles/meta', (req, res) => {
  const fs = require('fs');
  try {
    const exists = fs.existsSync(tilesDir);
    Logger.engine(`[tiles/meta] tilesDir=${tilesDir} exists=${exists}`);
    if (!exists) return res.json({ minZoom: null, maxZoom: null });
    const entries = fs.readdirSync(tilesDir);
    Logger.engine(`[tiles/meta] entries=${JSON.stringify(entries)}`);
    const zooms = entries.map(d => parseInt(d)).filter(n => !isNaN(n)).sort((a, b) => a - b);
    if (!zooms.length) return res.json({ minZoom: null, maxZoom: null });
    // gen_tiles.py writes meta.json with the image format; older tile sets are PNG
    let format = 'png';
    const metaPath = path.join(tilesDir, 'meta.json');
    if (fs.existsSync(metaPath)) {
      const fileMeta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
      if (['png', 'webp'].includes(fileMeta.format)) format = fileMeta.format;
    }
    res.json({ minZoom: zooms[0], maxZoom: zooms[zooms.length - 1], format });
  } catch (err) {
    Logger.error(err, { endpoint: '/tiles/meta', method: 'GET' });
    res.status(500).json({ minZoom: null, maxZoom: null });
  }
});

app.use('/tiles', express.static(tilesDir, {
  maxAge: process.env.NODE_ENV === 'production' ? '7d' : 0,
  fallthrough: true,
}));

// Routes
const apiRoutes = require('./routes/api')();
app.use('/api', apiRoutes);

// Unknown API routes: JSON 404 instead of Express's default HTML
app.use('/api', (req, res) => {
  res.status(404).json({ success: false, message: 'Ruta no encontrada' });
});

// Health check
app.get('/health', (req, res) => res.json({ status: 'ok', database: 'connected' }));

// Start Server
app.listen(PORT, async () => {
  console.log(`🚀 Server running on http://localhost:${PORT}`);
  await loadGameConfig(pool, logGameEvent);
  await loadGeoCultureCache();
  await loadAuditFlag();
  SuspicionDetector.start();

  // Respect engine_auto_start flag persisted in game_config.
  // Defaults to true (start engine) unless an admin explicitly stopped it.
  const shouldAutoStart = CONFIG.system?.engine_auto_start !== false;
  // A crash in the middle of a turn leaves the flag set and blocks every action.
  // The turn itself was rolled back, so clear the flag before the engine starts.
  await pool.query('UPDATE world_state SET is_processing = FALSE WHERE id = 1')
    .catch(err => console.error('No se pudo limpiar is_processing:', err.message));
  // Realm colours: fix any clash left by older colour rules before the first turn
  await require('./src/logic/realmColors').refreshRealmColors(pool);

  if (shouldAutoStart) {
    startTimeEngine(pool, CONFIG);
  } else {
    console.log('⏸️  Engine auto-start disabled — use the admin panel to start it manually.');
  }
});

module.exports = app;
