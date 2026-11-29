'use strict';

const directions = new Set([
    'leftToRight', 'rightToLeft', 'topToBottom', 'bottomToTop',
    'topLeftToBottomRight', 'bottomRightToTopLeft',
    'topRightToBottomLeft', 'bottomLeftToTopRight'
]);
const hexColor = /^#[0-9a-f]{6}$/i;

function integer(value, min, max, label) {
    if (typeof value === 'string' && value.trim()) value = Number(value);
    if (!Number.isInteger(value) || value < min || value > max) {
        throw new Error(`${label} must be a whole number from ${min} to ${max}`);
    }
    return value;
}

function color(value, label) {
    if (typeof value !== 'string' || !hexColor.test(value.trim())) {
        throw new Error(`${label} must use #RRGGBB`);
    }
    return value.trim();
}

function colorOptions(config, read, overridesKey, label) {
    const options = {};
    switch (config.effect) {
        case 'gradient':
            options.gradientEnd = color(read('gradientEnd'), 'End color');
            break;
        case 'rainbow':
            options.rainbow = true;
            break;
    }
    if (options.gradientEnd || options.rainbow) {
        if (config.gradientDirection) {
            if (!directions.has(config.gradientDirection)) {
                throw new Error('Unknown color direction');
            }
            options.gradientDirection = config.gradientDirection;
        }
        if (config.gradientCycleMs !== '' && config.gradientCycleMs != null) {
            options.gradientCycleMs = integer(read('gradientCycleMs'), 250, 60000, 'Color cycle');
        }
    }
    if (config[overridesKey]) {
        const input = read(overridesKey);
        const pixels = typeof input === 'string' ? JSON.parse(input) : input;
        if (!Array.isArray(pixels) || pixels.length > 64) {
            throw new Error(`${label} overrides must be a JSON array with up to 64 entries`);
        }
        options[overridesKey] = pixels.map(value => value === null ? null : color(value, label));
    }
    return options;
}

module.exports = { integer, color, colorOptions };
