const crypto = require('crypto');
const { OAuth2Client } = require('google-auth-library');
const { startSession, sessionCookieOptions } = require('../middleware/auth');
const PlayerModel = require('../models/PlayerModel');
const pool = require('../../db');
const { Logger } = require('../utils/logger');

const escapeHtml = (v) => String(v ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

async function sendNewPlayerNotification(name, email) {
    try {
        const adminEmail = process.env.ADMIN_EMAIL;
        const apiKey     = process.env.RESEND_API_KEY;
        if (!adminEmail || !apiKey) return;

        const { Resend } = require('resend');
        const resend = new Resend(apiKey);
        await resend.emails.send({
            from: 'noreply@hispania210.com',
            to:   adminEmail,
            subject: `[Hispania 210] Nuevo jugador: ${String(name ?? '').replace(/[\r\n]+/g, ' ').slice(0, 80)}`,
            html: `
                <div style="font-family:serif;max-width:500px;background:#0a0804;color:#d4c4a0;padding:32px;border:1px solid #c9a84c33;border-radius:6px;">
                    <h2 style="color:#c9a84c;font-size:1.3rem;margin-bottom:16px;">⚔️ Nuevo jugador en la beta</h2>
                    <p><strong>Nombre:</strong> ${escapeHtml(name)}</p>
                    <p><strong>Email:</strong> ${escapeHtml(email)}</p>
                    <p style="margin-top:16px;color:#7a6128;font-size:0.85rem;">hispania210.com</p>
                </div>
            `
        });
    } catch (err) {
        Logger.error(err, { context: 'sendNewPlayerNotification', email });
    }
}

const getClient = () => new OAuth2Client(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    `${process.env.OAUTH_CALLBACK_BASE}/api/auth/google/callback`
);

// Login CSRF protection: a random `state` travels to Google and back, and must match
// the value stored in a short-lived cookie that only this browser has.
const STATE_COOKIE = 'oauth_state';
const stateCookieOptions = () => ({
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production' || process.env.COOKIE_SECURE === 'true',
    sameSite: 'lax',
    path: '/api/auth/google',
});

function stateMatches(expected, received) {
    if (typeof expected !== 'string' || typeof received !== 'string') return false;
    const a = Buffer.from(expected);
    const b = Buffer.from(received);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * GET /api/auth/google
 * Redirige al consent screen de Google.
 */
async function redirectToGoogle(req, res) {
    try {
        const client = getClient();
        const state = crypto.randomBytes(32).toString('hex');
        res.cookie(STATE_COOKIE, state, { ...stateCookieOptions(), maxAge: 10 * 60 * 1000 });
        const url = client.generateAuthUrl({
            access_type: 'online',
            scope: ['profile', 'email'],
            prompt: 'select_account',
            state,
        });
        res.redirect(url);
    } catch (err) {
        Logger.error(err, { endpoint: '/api/auth/google', method: 'GET' });
        res.redirect(`${process.env.FRONTEND_URL || ''}/?error=oauth`);
    }
}

/**
 * GET /api/auth/google/callback
 * Intercambia el code, busca o crea el player, emite JWT y redirige al mapa.
 */
async function handleGoogleCallback(req, res) {
    const { code, error, state } = req.query;
    const expectedState = req.cookies?.[STATE_COOKIE];
    res.clearCookie(STATE_COOKIE, stateCookieOptions());

    if (error || !code) {
        return res.redirect(`${process.env.FRONTEND_URL || ''}/?error=cancelado`);
    }
    if (!stateMatches(expectedState, state)) {
        Logger.error(new Error('OAuth state mismatch'), { endpoint: '/api/auth/google/callback', ip: req.ip });
        return res.redirect(`${process.env.FRONTEND_URL || ''}/?error=oauth`);
    }

    try {
        const client = getClient();

        // 1. Exchange code → tokens
        const { tokens } = await client.getToken(code);

        // 2. Verify id_token → profile
        const ticket = await client.verifyIdToken({
            idToken: tokens.id_token,
            audience: process.env.GOOGLE_CLIENT_ID
        });
        const { sub: googleId, email, email_verified, name, given_name, family_name } = ticket.getPayload();
        if (email_verified !== true) {
            Logger.error(new Error('OAuth login with unverified email'), { endpoint: '/api/auth/google/callback' });
            return res.redirect(`${process.env.FRONTEND_URL || ''}/?error=oauth`);
        }

        // 3. Buscar cuenta OAuth existente
        const existing = await PlayerModel.FindOAuthAccount('google', googleId);

        let playerId;

        if (existing) {
            playerId = existing.player_id;
            Logger.action(`Login OAuth Google: player ${playerId}`, playerId);
        } else {
            // 4. Crear player nuevo en transacción
            const dbClient = await pool.connect();
            try {
                await dbClient.query('BEGIN');
                const username = `google_${googleId.slice(-10)}`;
                playerId = await PlayerModel.CreateOAuthPlayer(dbClient, {
                    username,
                    display_name: name,
                    first_name:   given_name ?? name,
                    last_name:    family_name ?? '',
                    email,
                    provider: 'google',
                    provider_id: googleId
                });
                await dbClient.query('COMMIT');
                Logger.action(`Registro OAuth Google: nuevo player ${playerId} (${email})`, playerId);
                sendNewPlayerNotification(name, email);
            } catch (err) {
                await dbClient.query('ROLLBACK');
                if (err.code === '23505') {
                    // Email ya registrado con otra cuenta de Google → multicuenta
                    Logger.action(`Intento multicuenta bloqueado: email ${email}`, null);
                    return res.redirect(`${process.env.FRONTEND_URL || ''}/?error=multicuenta`);
                }
                throw err;
            } finally {
                dbClient.release();
            }
        }

        // 5. Fetch player para JWT payload
        const player = await PlayerModel.GetPlayerById(playerId);
        if (!player || player.deleted) {
            return res.redirect(`${process.env.FRONTEND_URL || ''}/?error=oauth`);
        }

        // 6. New session (closes the account's other devices) and cookie, as in LoginService.Login
        const token = await startSession(pool, player);

        res.cookie('access_token', token, sessionCookieOptions());

        const frontend = process.env.FRONTEND_URL || '';
        res.redirect(`${frontend}/map`);

    } catch (err) {
        Logger.error(err, { endpoint: '/api/auth/google/callback', method: 'GET' });
        res.redirect(`${process.env.FRONTEND_URL || ''}/?error=oauth`);
    }
}

module.exports = { redirectToGoogle, handleGoogleCallback };
