const express = require('express');
const {
  listRules,
  discoverRules,
  updateRuleStatus,
  deleteRule,
} = require('../controllers/ruleController');
const { authenticate } = require('../middleware/auth');
const { validateRequest } = require('../middleware/validateRequest');
const { schemas } = require('../middleware/requestSchemas');

const router = express.Router();

router.use(authenticate);

router.get('/:projectId/rules', validateRequest({
  params: schemas.projectIdParams,
  query: schemas.ruleListQuery,
}), listRules);
router.post('/:projectId/rules/discover', validateRequest({
  params: schemas.projectIdParams,
  body: schemas.discoverRules,
}), discoverRules);
router.put('/:projectId/rules/:ruleId/status', validateRequest({
  params: schemas.ruleParams,
  body: schemas.updateRule,
}), updateRuleStatus);
router.delete('/:projectId/rules/:ruleId', validateRequest({ params: schemas.ruleParams }), deleteRule);

module.exports = router;
