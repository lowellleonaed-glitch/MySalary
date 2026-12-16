'use strict';

const { createUnsubscribeHandler } = require('../../lib/push');

module.exports = createUnsubscribeHandler();
module.exports.createHandler = createUnsubscribeHandler;
