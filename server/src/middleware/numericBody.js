'use strict';

/**
 * numericBody.js
 *
 * JSON bodies can carry numbers as strings, and JavaScript then joins them instead of adding
 * them (100 + "1" = "1001"), compares them as text, or turns " 500" into NaN. Several handlers
 * created troops that way. This middleware runs before every API route and makes identifier
 * and quantity fields real integers, at any depth (troops[].quantity, units[].unit_type_id...):
 *
 *   - names ending in `_id` or `Id`, and `id`, `quantity`, `amount`, `count`
 *   - a number is kept if it is a safe integer
 *   - a string of digits (optional leading minus, no spaces) becomes that integer
 *   - null / undefined are left alone (optional fields)
 *   - anything else (" 500", "5abc", 1.5, true, objects) → 400
 *
 * Range checks (> 0, ownership...) stay in each handler.
 */

const INTEGER_KEY = /(^id$|_id$|[a-z]Id$|^quantity$|^amount$|^count$)/;
const INTEGER_STRING = /^-?\d{1,15}$/;

class InvalidNumberError extends Error {
    constructor(path) {
        super(`El campo «${path}» debe ser un número entero.`);
        this.path = path;
    }
}

function toInteger(value, path) {
    if (value === null || value === undefined) return value;
    if (typeof value === 'number') {
        if (Number.isSafeInteger(value)) return value;
        throw new InvalidNumberError(path);
    }
    if (typeof value === 'string' && INTEGER_STRING.test(value)) return Number(value);
    throw new InvalidNumberError(path);
}

function normalise(node, path, depth) {
    if (depth > 6 || node === null || typeof node !== 'object') return;
    if (Array.isArray(node)) {
        node.forEach((item, i) => normalise(item, `${path}[${i}]`, depth + 1));
        return;
    }
    for (const key of Object.keys(node)) {
        const childPath = path ? `${path}.${key}` : key;
        const value = node[key];
        if (INTEGER_KEY.test(key)) {
            node[key] = toInteger(value, childPath);
        } else {
            normalise(value, childPath, depth + 1);
        }
    }
}

function numericBody(req, res, next) {
    if (!req.body || typeof req.body !== 'object') return next();
    try {
        normalise(req.body, '', 0);
        return next();
    } catch (err) {
        if (err instanceof InvalidNumberError) {
            return res.status(400).json({ success: false, message: err.message });
        }
        return next(err);
    }
}

module.exports = { numericBody, normalise, InvalidNumberError };
