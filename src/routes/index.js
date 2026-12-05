/**
 * Tập hợp toàn bộ route API của hệ thống.
 */
'use strict';

const { Router } = require('../core/router');

/** Tạo router đã đăng ký đầy đủ các nhóm API. */
function buildRouter() {
  const router = new Router();

  require('../controllers/auth.controller').register(router);
  require('../controllers/catalog.controller').register(router);
  require('../controllers/people.controller').register(router);
  require('../controllers/sales.controller').register(router);
  require('../controllers/crm.controller').register(router);
  require('../controllers/report.controller').register(router);
  require('../controllers/admin.controller').register(router);

  return router;
}

module.exports = { buildRouter };
