const jwt = require('jsonwebtoken');

const crypto = require('crypto');

const IS_PRODUCTION = process.env.NODE_ENV === 'production';
const MIN_SECRET_LENGTH = 32;

// The secret must come from the environment. In production the server refuses to
// start without a long one; in development a random per-process secret is used
// (sessions end on every restart) so a known literal never signs tokens.
function resolveJwtSecret() {
    const secret = process.env.JWT_SECRET;
    if (secret && secret.length >= MIN_SECRET_LENGTH) return secret;
    if (IS_PRODUCTION) {
        throw new Error(`JWT_SECRET no definido o demasiado corto (mínimo ${MIN_SECRET_LENGTH} caracteres). El servidor no arranca sin él.`);
    }
    console.warn('[auth] JWT_SECRET ausente o corto: se usa un secreto aleatorio temporal (las sesiones se pierden al reiniciar).');
    return crypto.randomBytes(48).toString('hex');
}

const JWT_SECRET = resolveJwtSecret();
const JWT_EXPIRES_IN = '7d';
const SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

// Single source of truth for the session cookie attributes (set and clear must match).
// Secure in production (HTTPS behind Caddy); COOKIE_SECURE=true forces it elsewhere.
function sessionCookieOptions({ withMaxAge = true } = {}) {
    const opts = {
        httpOnly: true,
        secure: IS_PRODUCTION || process.env.COOKIE_SECURE === 'true',
        sameSite: 'lax',
        path: '/',
    };
    if (withMaxAge) opts.maxAge = SESSION_MAX_AGE_MS;
    return opts;
}

// ── Per-player write queue ──────────────────────────────────────────────────
// A player's write requests run one at a time (reads stay parallel). Many handlers
// check gold, troops or a cooldown and then act on it; two parallel requests from the
// same player would both pass the check. Serialising them closes that whole family.
// Valid while one backend process serves the game (docker-compose runs one); with
// several processes this needs a database advisory lock instead.
const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const WRITE_LOCK_TIMEOUT_MS = 30_000;
const playerWriteQueues = new Map();

function acquirePlayerWriteLock(playerId) {
    let unlock;
    const held = new Promise(resolve => { unlock = resolve; });
    const previous = playerWriteQueues.get(playerId) ?? Promise.resolve();
    const tail = previous.then(() => held);
    playerWriteQueues.set(playerId, tail);
    return previous.then(() => {
        let released = false;
        const release = () => {
            if (released) return;
            released = true;
            clearTimeout(timer);
            unlock();
            if (playerWriteQueues.get(playerId) === tail) playerWriteQueues.delete(playerId);
        };
        // A request that never finishes must not block the player forever
        const timer = setTimeout(release, WRITE_LOCK_TIMEOUT_MS);
        return release;
    });
}

/**
 * Middleware: Authenticate JWT from HttpOnly cookie
 * Extracts and verifies JWT from 'access_token' cookie
 * Sets req.user = { player_id, username, display_name, role, impersonated_by, impersonator_name }
 */
const authenticateToken = async (req, res, next) => {
    const { Logger } = require('../utils/logger');

    try {
        // Extract token from HttpOnly cookie
        const token = req.cookies.access_token;

        if (!token) {
            Logger.error(new Error('Unauthorized access attempt - No token provided'), {
                endpoint: req.originalUrl || req.url,
                method: req.method,
                ip: req.ip || req.connection.remoteAddress
            });

            return res.status(401).json({
                success: false,
                message: 'Autenticación requerida. Por favor, inicia sesión.'
            });
        }

        // Verify JWT signature and decode payload
        const decoded = jwt.verify(token, JWT_SECRET);

        // The token only proves who the player is; role, name and account state come from
        // the database on every request, so a block, deletion, role change or logout
        // (session_version bump) takes effect at once. Fail closed if the lookup fails.
        const ids = [decoded.player_id];
        if (decoded.imp) ids.push(decoded.imp);
        let rows;
        try {
            const pool = require('../../db');
            ({ rows } = await pool.query(
                `SELECT player_id, username, display_name, role, is_blocked, blocked_reason,
                        deleted, session_version
                 FROM players WHERE player_id = ANY($1::int[])`,
                [ids]
            ));
        } catch (dbErr) {
            Logger.error(dbErr, { context: 'authenticateToken', endpoint: req.originalUrl || req.url });
            return res.status(503).json({ success: false, message: 'No se pudo verificar la sesión. Inténtalo de nuevo en unos segundos.' });
        }
        const player = rows.find(r => r.player_id === decoded.player_id);
        const impersonator = decoded.imp ? rows.find(r => r.player_id === decoded.imp) : null;

        const sessionEnded =
            !player || player.deleted
            || (decoded.sv ?? 0) !== player.session_version
            || (decoded.imp && (!impersonator || impersonator.deleted || impersonator.is_blocked
                || impersonator.role !== 'admin' || (decoded.imp_sv ?? 0) !== impersonator.session_version));
        if (sessionEnded) {
            res.clearCookie('access_token', sessionCookieOptions({ withMaxAge: false }));
            // A newer session_version means the account was opened (or closed) on another
            // device: tell the player, so a shared account is noticed.
            const replaced = player && !player.deleted && !decoded.imp
                && (decoded.sv ?? 0) < player.session_version;
            return res.status(401).json(replaced
                ? { success: false, code: 'session_replaced', message: 'Tu sesión se ha cerrado porque la cuenta se ha abierto o cerrado en otro dispositivo.' }
                : { success: false, message: 'Tu sesión ha terminado. Vuelve a iniciar sesión.' });
        }
        if (player.is_blocked && !impersonator) {
            return res.status(403).json({
                success: false,
                message: `Tu cuenta ha sido bloqueada. ${player.blocked_reason || 'Contacta con un administrador.'}`,
            });
        }

        req.user = {
            player_id:       player.player_id,
            username:        player.username,
            display_name:    player.display_name,
            role:            player.role || 'player',
            impersonated_by: impersonator ? impersonator.player_id : null,
            impersonator_name: impersonator ? (impersonator.display_name || impersonator.username) : null,
        };

        if (WRITE_METHODS.has(req.method)) {
            const { withinWriteBudget } = require('./rateLimiter');
            if (!withinWriteBudget(req, player.player_id)) {
                res.set('Retry-After', '60');
                return res.status(429).json({ success: false, message: 'Demasiadas acciones seguidas. Espera un momento antes de continuar.' });
            }
            const release = await acquirePlayerWriteLock(player.player_id);
            res.on('finish', release);
            res.on('close', release);
        }

        next();
    } catch (error) {
        const { Logger } = require('../utils/logger');

        if (error.name === 'JsonWebTokenError') {
            Logger.error(new Error('Invalid JWT token'), {
                endpoint: req.originalUrl || req.url,
                method: req.method,
                error: error.message
            });

            return res.status(401).json({
                success: false,
                message: 'Token inválido. Por favor, inicia sesión nuevamente.'
            });
        }

        if (error.name === 'TokenExpiredError') {
            Logger.error(new Error('Expired JWT token'), {
                endpoint: req.originalUrl || req.url,
                method: req.method,
                expiredAt: error.expiredAt
            });

            return res.status(401).json({
                success: false,
                message: 'Tu sesión ha expirado. Por favor, inicia sesión nuevamente.'
            });
        }

        Logger.error(error, {
            endpoint: req.originalUrl || req.url,
            method: req.method
        });

        return res.status(500).json({
            success: false,
            message: 'Error interno del servidor'
        });
    }
};

/**
 * Middleware: Require Admin role
 * Must be used AFTER authenticateToken
 */
const requireAdmin = (req, res, next) => {
    const { Logger } = require('../utils/logger');

    try {
        if (!req.user) {
            Logger.error(new Error('requireAdmin called before authenticateToken'), {
                endpoint: req.originalUrl || req.url,
                method: req.method
            });

            return res.status(401).json({
                success: false,
                message: 'Autenticación requerida. Por favor, inicia sesión.'
            });
        }

        if (req.user.role !== 'admin') {
            Logger.error(new Error('Non-admin user attempted admin access'), {
                endpoint: req.originalUrl || req.url,
                method: req.method,
                userId: req.user.player_id,
                username: req.user.username,
                role: req.user.role
            });

            return res.status(403).json({
                success: false,
                message: 'Acceso denegado. Se requieren permisos de administrador.'
            });
        }

        next();
    } catch (error) {
        Logger.error(error, {
            endpoint: req.originalUrl || req.url,
            method: req.method,
            userId: req.user?.player_id
        });

        return res.status(500).json({
            success: false,
            message: 'Error interno del servidor'
        });
    }
};

/**
 * Session token. It carries only identity and the session_version it was issued with;
 * everything else is read from the database in authenticateToken.
 * @param {{ player_id: number, session_version?: number }} player
 * @param {{ impersonator?: { player_id: number, session_version?: number } }} [opts]
 * @returns {string} Signed JWT
 */
const IMPERSONATION_EXPIRES_IN = '8h';
const generateToken = (player, { impersonator } = {}) => {
    const payload = { player_id: player.player_id, sv: player.session_version ?? 0 };
    if (impersonator) {
        payload.imp = impersonator.player_id;
        payload.imp_sv = impersonator.session_version ?? 0;
    }
    return jwt.sign(payload, JWT_SECRET, {
        expiresIn: impersonator ? IMPERSONATION_EXPIRES_IN : JWT_EXPIRES_IN
    });
};

/** Ends every open session of the player (logout, block, deletion, role change) */
const revokeSessions = (db, playerId) =>
    db.query('UPDATE players SET session_version = session_version + 1 WHERE player_id = $1', [playerId]);

/**
 * Login: one open session per account. Ends the player's other sessions (another device
 * or browser) and returns the token of the new one, so an account cannot be played from
 * two places at once. Impersonation does not use this: it leaves the account's session open.
 * @param {{ query: Function }} db
 * @param {{ player_id: number }} player
 * @returns {Promise<string>} Signed JWT
 */
async function startSession(db, player) {
    const { rows } = await db.query(
        'UPDATE players SET session_version = session_version + 1 WHERE player_id = $1 RETURNING session_version',
        [player.player_id]
    );
    if (!rows.length) throw new Error(`startSession: player ${player.player_id} not found`);
    return generateToken({ player_id: player.player_id, session_version: rows[0].session_version });
}

module.exports = {
    authenticateToken,
    requireAdmin,
    generateToken,
    revokeSessions,
    startSession,
    acquirePlayerWriteLock,
    sessionCookieOptions,
    JWT_EXPIRES_IN
};
