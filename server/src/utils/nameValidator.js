/**
 * Validation for free-text names that players choose (armies, divisions, adopted characters).
 * Only letters, digits, spaces and a few punctuation marks: no markup characters
 * (< > " & ` etc.) and no line breaks, so a name can never carry HTML or forge log lines.
 */
const { isProfane } = require('./profanityFilter');

const NAME_RE = /^[\p{L}\p{N}][\p{L}\p{N} '.\-_]*$/u;

/**
 * @param {*} value - the raw value from the request
 * @param {{ min: number, max: number, label: string }} rule
 * @returns {string|null} a Spanish error message, or null when the name is valid
 */
function validateName(value, { min, max, label }) {
    if (typeof value !== 'string') return `${label} no es válido.`;
    const name = value.trim();
    if (name.length < min || name.length > max) {
        return `${label} debe tener entre ${min} y ${max} caracteres.`;
    }
    if (!NAME_RE.test(name)) {
        return `${label} solo puede contener letras, números, espacios, guiones, guiones bajos, apóstrofos y puntos, y debe empezar por una letra o un número.`;
    }
    if (isProfane(name)) return 'Ese nombre no está permitido.';
    return null;
}

const NAME_RULES = {
    army:     { min: 3, max: 25, label: 'El nombre del ejército' },
    division: { min: 3, max: 50, label: 'El nombre de la comarca' },
    person:   { min: 2, max: 40, label: 'El nombre' },
    lineage:  { min: 3, max: 30, label: 'El nombre del linaje' },
};

module.exports = { validateName, NAME_RULES };
