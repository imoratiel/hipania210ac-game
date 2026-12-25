/**
 * Only messages written for the player reach the client. Database and runtime errors
 * (table names, SQL, stack details) stay in the logs and the player gets a generic text.
 *
 * A message is public when the error is a GameActionError or was created with publicError().
 */

/** An Error whose message is meant for the player (Spanish, no internals) */
function publicError(message) {
    const err = new Error(message);
    err.expose = true;
    return err;
}

function isPublic(err) {
    return !!err && (err.expose === true || err.name === 'GameActionError');
}

/** The error's own message if it is public, the fallback otherwise */
function publicMessage(err, fallback = 'Error interno del servidor') {
    return isPublic(err) ? err.message : fallback;
}

module.exports = { publicError, isPublic, publicMessage };
