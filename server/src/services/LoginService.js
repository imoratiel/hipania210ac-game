const bcrypt = require('bcrypt');
const { Logger, logAudit } = require('../utils/logger');
const PlayerModel = require('../models/PlayerModel.js');
const { generateToken, revokeSessions, startSession, sessionCookieOptions } = require('../middleware/auth');

// Compared against when the username does not exist, so both failures take the same time
// and the response time does not reveal which usernames exist.
const DUMMY_HASH = bcrypt.hashSync('fake_secret_timing_equaliser', 10);
const displayNameValidator = require('../utils/displayNameValidator');

class LoginService {
    async Login(req,res){
        const _loginStart = Date.now();
        const _loginIp = req.ip || req.headers['x-forwarded-for'] || '';
        try {
            if (process.env.PASSWORD_LOGIN_ENABLED === 'false') {
                return res.status(403).json({ success: false, message: 'El acceso con contraseña está desactivado. Entra con Google.' });
            }
            const { username, password } = req.body;

            if (typeof username !== 'string' || typeof password !== 'string' || !username || !password) {
                Logger.error(new Error('Login attempt without credentials'), {
                    endpoint: '/api/auth/login',
                    method: 'POST'
                });
                return res.status(400).json({ success: false, message: 'Usuario y contraseña requeridos' });
            }

            const result = await PlayerModel.GetPlayerByUsername(username);
            const found = result.rows[0];
            // Always run one bcrypt comparison (dummy hash for unknown or deleted accounts)
            const passwordMatches = await bcrypt.compare(password, found && !found.deleted && found.password ? found.password : DUMMY_HASH);

            if (!found || found.deleted) {
                Logger.error(new Error('Login attempt with non-existent user'), {
                    endpoint: '/api/auth/login',
                    method: 'POST',
                    username
                });
                logAudit({ ts: new Date().toISOString(), pid: 0, un: username, ip: _loginIp, action: 'LOGIN_FAIL', endpoint: 'POST /api/auth/login', status: 401, ms: Date.now() - _loginStart, meta: {} });
                return res.status(401).json({ success: false, message: 'Usuario o contraseña incorrectos' });
            }

            const user = found;
            if (!passwordMatches) {
                Logger.error(new Error('Login attempt with incorrect password'), {
                    endpoint: '/api/auth/login',
                    method: 'POST',
                    userId: user.player_id,
                    username: user.username
                });
                logAudit({ ts: new Date().toISOString(), pid: user.player_id, un: user.username, ip: _loginIp, action: 'LOGIN_FAIL', endpoint: 'POST /api/auth/login', status: 401, ms: Date.now() - _loginStart, meta: {} });
                return res.status(401).json({ success: false, message: 'Usuario o contraseña incorrectos' });
            }

            // One session per account: logging in here closes the other devices
            const token = await startSession(require('../../db.js'), user);

            // Send token as HttpOnly cookie
            res.cookie('access_token', token, sessionCookieOptions());

            // Log successful login
            Logger.action(`JWT generado y enviado para usuario ${username} (${user.role})`, user.player_id);
            console.log(`✓ User logged in: ${user.username} (${user.role}) - JWT issued`);
            logAudit({ ts: new Date().toISOString(), pid: user.player_id, un: user.username, ip: _loginIp, action: 'LOGIN_OK', endpoint: 'POST /api/auth/login', status: 200, ms: Date.now() - _loginStart, meta: {} });

            res.json({
                success: true,
                user: {
                    player_id: user.player_id,
                    username: user.username,
                    display_name: user.display_name,
                    role: user.role || 'player',
                    capital_h3: user.capital_h3,
                    gold: user.gold,
                    is_initialized: user.is_initialized ?? false
                }
            });
        } catch (error) {
            console.error('Login error:', error);
            Logger.error(error, {
                endpoint: '/api/auth/login',
                method: 'POST'
            });
            res.status(500).json({ success: false, message: 'Error interno del servidor' });
        }
    }
    async Logout(req,res){
        const userId = req.user?.player_id;
        const username = req.user?.username;

        // End every session of the person who is really logged in (the administrator when
        // impersonating), not just this browser's cookie
        try {
            const pool = require('../../db.js');
            await revokeSessions(pool, req.user?.impersonated_by ?? userId);
        } catch (err) {
            Logger.error(err, { endpoint: '/api/auth/logout', userId });
        }
        res.clearCookie('access_token', sessionCookieOptions({ withMaxAge: false }));

        // Log successful logout
        if (userId) {
            Logger.action(`Cerró sesión (JWT invalidado)`, userId);
            console.log(`✓ User logged out: ${username}`);
        }

        res.json({ success: true, message: 'Sesión cerrada exitosamente' });
    }
    /** POST /auth/stop-impersonation — back to the administrator's own session */
    async StopImpersonation(req, res) {
        const adminId = req.user?.impersonated_by;
        if (!adminId) return res.status(400).json({ success: false, message: 'No estás dentro de otra cuenta.' });
        try {
            const admin = await PlayerModel.GetPlayerById(adminId);
            if (!admin || admin.deleted || admin.is_blocked || admin.role !== 'admin') {
                res.clearCookie('access_token', sessionCookieOptions({ withMaxAge: false }));
                return res.status(401).json({ success: false, message: 'Tu sesión ha terminado. Vuelve a iniciar sesión.' });
            }
            res.cookie('access_token', generateToken(admin), sessionCookieOptions());
            Logger.action(`Vuelve a su cuenta tras entrar como player ${req.user.player_id}`, adminId);
            return res.json({ success: true });
        } catch (error) {
            Logger.error(error, { endpoint: '/api/auth/stop-impersonation', userId: adminId });
            return res.status(500).json({ success: false, message: 'No se pudo volver a tu cuenta.' });
        }
    }

    async AuthMe(req, res) {
        const pool = require('../../db.js');
        try {
            // Fetch is_initialized from DB (not in JWT payload)
            const result = await pool.query(
                `SELECT p.is_initialized, p.gender, p.culture_id, p.display_name, p.avatar_version,
                        c.name AS culture_name,
                        CASE WHEN p.gender = 'F' THEN nr.title_female ELSE nr.title_male END AS noble_title
                 FROM players p
                 LEFT JOIN cultures c    ON c.id  = p.culture_id
                 LEFT JOIN noble_ranks nr ON nr.id = p.noble_rank_id
                 WHERE p.player_id = $1`,
                [req.user.player_id]
            );
            const row            = result.rows[0];
            const is_initialized = row?.is_initialized ?? false;
            const gender         = row?.gender ?? 'M';
            const culture_id     = row?.culture_id ?? null;
            const culture_name   = row?.culture_name ?? null;
            const display_name   = row?.display_name ?? req.user.display_name;
            const noble_title    = row?.noble_title ?? null;
            const avatar_version = row?.avatar_version ?? 0;
            const protection     = await require('../logic/newbieProtection').getProtection(pool, req.user.player_id);
            res.json({
                success: true,
                user: {
                    player_id:      req.user.player_id,
                    username:       req.user.username,
                    display_name,
                    role:           req.user.role,
                    is_initialized,
                    gender,
                    culture_id,
                    culture_name,
                    noble_title,
                    avatar_version,
                    // New-player protection: null when not protected
                    newbie_protection: protection.protected
                        ? { until_turn: protection.until_turn, max_divisions: protection.max_divisions }
                        : null,
                    impersonated_by:   req.user.impersonated_by,
                    impersonator_name: req.user.impersonator_name,
                }
            });
        } catch (error) {
            Logger.error(error, { endpoint: '/api/auth/me', method: 'GET', userId: req.user?.player_id });
            res.status(500).json({ success: false, message: 'Error al verificar sesión' });
        }
    }

    async UpdateProfile(req, res) {
        const pool = require('../../db.js');
        try {
            const player_id = req.user.player_id;
            const { display_name } = req.body;

            const validation = displayNameValidator.validate(display_name);
            if (!validation.valid) {
                return res.status(400).json({ success: false, error: validation.error });
            }
            const sanitized = validation.sanitized;

            const result = await pool.query(
                'UPDATE players SET display_name = $1 WHERE player_id = $2 RETURNING player_id, username, display_name, role, capital_h3, gold',
                [sanitized, player_id]
            );

            if (result.rows.length === 0) {
                return res.status(404).json({ success: false, error: 'Jugador no encontrado' });
            }

            const updated = result.rows[0];

            // No new token: the name is read from the database on every request

            Logger.action(`Nombre de personaje actualizado: "${updated.display_name}"`, player_id);

            return res.json({
                success: true,
                user: {
                    player_id: updated.player_id,
                    username: updated.username,
                    display_name: updated.display_name,
                    role: updated.role,
                    capital_h3: updated.capital_h3,
                    gold: updated.gold
                }
            });
        } catch (error) {
            Logger.error(error, { context: 'LoginService.UpdateProfile', player_id: req.user?.player_id });
            return res.status(500).json({ success: false, error: 'Error al actualizar el perfil' });
        }
    }
}

module.exports = new LoginService();