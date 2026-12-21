'use strict';

const { createResubscribeHandler } = require('../../lib/push');

module.exports = createResubscribeHandler();

module.exports.createHandler = createResubscribeHandler;
