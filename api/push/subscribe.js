'use strict';

const { createSubscribeHandler } = require('../../lib/push');

module.exports = createSubscribeHandler();
module.exports.createHandler = createSubscribeHandler;
