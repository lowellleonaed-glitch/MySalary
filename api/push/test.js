'use strict';

const { createTestNotificationHandler } = require('../../lib/push');

module.exports = createTestNotificationHandler();
module.exports.createHandler = createTestNotificationHandler;
