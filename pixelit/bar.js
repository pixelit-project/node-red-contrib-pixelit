'use strict';
const tools = require('./lib/tools');

const { integer, color, colorOptions } = require('./lib/colors');

module.exports = red => {
    function Bar(config) {
        red.nodes.createNode(this, config);
        this.on('input', (msg, send, done) => {
            try {
                const read = key => typeof config[key] === 'number'
                    ? config[key]
                    : tools.getValue(red, config[key], msg);
                const position = {};
                for (const [key, field] of Object.entries({ x: 'startX', y: 'startY', x2: 'x2', y2: 'y2' })) {
                    position[key] = integer(read(field), -32768, 32767, key);
                }
                const bar = { position, hexColor: color(read('color'), 'Base color') };
                Object.assign(bar, colorOptions(config, read, 'pixelColors', 'LED color'));

                const bars = msg.bars ?? [];
                if (!Array.isArray(bars) || bars.length + Number(msg.bar != null) >= 32) {
                    throw new Error('A screen can contain up to 32 bars');
                }
                msg.bars = [...bars, bar];
                (send || this.send.bind(this))(msg);
                if (done) done();
            } catch (error) {
                if (done) done(error);
                else this.error(error, msg);
            }
        });
    }
    red.nodes.registerType('Bar', Bar);
};
