'use strict';

const { createDispatchHandler } = require('../../lib/push');

module.exports = createDispatchHandler();
module.exports.createHandler = createDispatchHandler;
