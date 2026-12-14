const express = require('express');
const {
  createExecution,
  listExecutions,
  approveExecution,
  rejectExecution,
  listActivity,
  getAgentStatus,
  downloadArtifact,
} = require('../controllers/agentController');
const { authenticate } = require('../middleware/auth');
const { validateRequest } = require('../middleware/validateRequest');
const { schemas } = require('../middleware/requestSchemas');

const router = express.Router();
router.use(authenticate);
router.get('/status', getAgentStatus);
router.get('/artifacts/:id/download', validateRequest({ params: schemas.taskParams }), downloadArtifact);
router.get('/executions', listExecutions);
router.post('/executions', validateRequest({ body: schemas.agentExecution }), createExecution);
router.post('/executions/:id/approve', validateRequest({
  params: schemas.taskParams,
  body: schemas.approval,
}), approveExecution);
router.post('/executions/:id/reject', validateRequest({
  params: schemas.taskParams,
  body: schemas.reject,
}), rejectExecution);
router.get('/activity', listActivity);

module.exports = router;