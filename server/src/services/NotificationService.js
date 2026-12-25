const { Logger } = require('../utils/logger');
const NotificationModel = require('../models/NotificationModel.js');
const TurnModel = require('../models/TurnModel.js');

// Player-facing notifications carry no emojis and no ALL-CAPS headers:
// "🔭 ESPIONAJE EXITOSO (Turno 12)" → "**Espionaje exitoso (turno 12)**"
const EMOJI_RE = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}]\uFE0F?|\u200D|\uFE0F/gu;
const SHOUT_RE = /^(?:[A-ZÁÉÍÓÚÜÑ]{3,}(?:\s+[A-ZÁÉÍÓÚÜÑ]{2,})+|[A-ZÁÉÍÓÚÜÑ]{6,})(?=$|[\s(:.,—-])/u;

function tidyNotificationContent(content) {
    const lines = String(content ?? '')
        .replace(EMOJI_RE, '')
        .split('\n')
        .map(l => l.replace(/^[ \t]+(?=\S)/, m => (m.length > 1 ? m : '')).replace(/[ \t]+$/, ''));
    const first = (lines[0] ?? '').trim();
    if (SHOUT_RE.test(first)) {
        const sentence = first.toLocaleLowerCase('es-ES').replace(/\p{L}/u, c => c.toLocaleUpperCase('es-ES'));
        lines[0] = `**${sentence}**`;
        if (lines.length > 1 && lines[1].trim() !== '') lines.splice(1, 0, '');
    } else {
        lines[0] = first;
    }
    return lines.join('\n');
}

class NotificationService {
    async getNotifications(req, res) {
        try {
            const player_id = req.user.player_id;
            const notifications = await NotificationModel.fetchByPlayer(player_id);
            res.json({ success: true, notifications });
        } catch (error) {
            Logger.error(error, { endpoint: '/notifications', method: 'GET', userId: req.user?.player_id });
            res.status(500).json({ success: false, message: 'Error al obtener notificaciones' });
        }
    }

    async markAsRead(req, res) {
        try {
            const player_id = req.user.player_id;
            const { id } = req.params;
            const updated = await NotificationModel.updateReadStatus(id, player_id);
            if (!updated) {
                return res.status(404).json({ success: false, message: 'Notificación no encontrada' });
            }
            res.json({ success: true });
        } catch (error) {
            Logger.error(error, { endpoint: '/notifications/:id/read', method: 'PUT', userId: req.user?.player_id });
            res.status(500).json({ success: false, message: 'Error al actualizar notificación' });
        }
    }

    async markAllAsRead(req, res) {
        try {
            const player_id = req.user.player_id;
            const count = await NotificationModel.markAllAsRead(player_id);
            Logger.action(`Notificaciones marcadas como leídas (${count}) por jugador ${player_id}`, player_id);
            res.json({ success: true, updated: count });
        } catch (error) {
            Logger.error(error, { endpoint: '/notifications/read-all', method: 'PUT', userId: req.user?.player_id });
            res.status(500).json({ success: false, message: 'Error al marcar notificaciones como leídas' });
        }
    }

    async markTypeAsRead(req, res) {
        try {
            const player_id = req.user.player_id;
            const { type } = req.body;
            if (!type) return res.status(400).json({ success: false, message: 'Tipo requerido' });
            const count = await NotificationModel.markByType(player_id, type);
            res.json({ success: true, updated: count });
        } catch (error) {
            Logger.error(error, { endpoint: '/notifications/read-type', method: 'PUT', userId: req.user?.player_id });
            res.status(500).json({ success: false, message: 'Error al marcar notificaciones' });
        }
    }

    async markAllAsUnread(req, res) {
        try {
            const player_id = req.user.player_id;
            const count = await NotificationModel.markAllAsUnread(player_id);
            res.json({ success: true, updated: count });
        } catch (error) {
            Logger.error(error, { endpoint: '/notifications/unread-all', method: 'PUT', userId: req.user?.player_id });
            res.status(500).json({ success: false, message: 'Error al marcar notificaciones como no leídas' });
        }
    }

    /**
     * Creates a system notification for a player.
     * @param {number} player_id
     * @param {string} type - 'HARVEST' | 'PRODUCTION' | 'EXPLORATION' | 'COMBAT' | 'MOVEMENT'
     * @param {string} content
     * @param {number} [turn_number] - If provided, skips the DB query for current turn
     */
    /**
     * Like createSystemNotification, but written with the caller's transaction client,
     * so the notice disappears if the action that caused it is rolled back.
     */
    async createInTransaction(client, player_id, type, content, turn_number) {
        await client.query(
            'INSERT INTO notifications (player_id, turn_number, type, content) VALUES ($1, $2, $3, $4)',
            [player_id, turn_number ?? 0, type, tidyNotificationContent(content)]
        );
    }

    async createSystemNotification(player_id, type, content, turn_number) {
        try {
            content = tidyNotificationContent(content);
            let turn = turn_number;
            if (turn === undefined || turn === null) {
                const world = await TurnModel.GetCurrentTurn();
                turn = world ? world.current_turn : 0;
            }
            return await NotificationModel.insert(player_id, turn, type, content);
        } catch (error) {
            Logger.error(error, { context: 'NotificationService.createSystemNotification', player_id, type });
        }
    }
}

module.exports = new NotificationService();
module.exports.tidyNotificationContent = tidyNotificationContent;
