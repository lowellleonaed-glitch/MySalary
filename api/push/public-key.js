'use strict';

const { createPublicKeyHandler } = require('../../lib/push');

module.exports = createPublicKeyHandler();
module.exports.createHandler = createPublicKeyHandler;
