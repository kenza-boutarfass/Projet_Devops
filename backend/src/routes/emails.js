const express = require('express');
const {
  listEmails,
  createDraft,
  updateDraft,
  approveAndSendEmail,
  rejectDraft,
  deleteDraft,
  getGmailStatus,
  connectGmail,
  gmailCallback,
  disconnectGmail,
} = require('../controllers/emailController');
const { authenticate } = require('../middleware/auth');
const { validateRequest } = require('../middleware/validateRequest');
const { schemas } = require('../middleware/requestSchemas');

const router = express.Router();

// OAuth2 callback from Google (verified via HMAC-signed state)
router.get('/gmail/callback', gmailCallback);

router.use(authenticate);
router.get('/gmail/status', getGmailStatus);
router.get('/gmail/connect', connectGmail);
router.delete('/gmail/disconnect', disconnectGmail);
router.get('/', validateRequest({ query: schemas.emailListQuery }), listEmails);
router.post('/draft', validateRequest({ body: schemas.createEmailDraft }), createDraft);
router.patch('/:id', validateRequest({ params: schemas.taskParams, body: schemas.updateEmailDraft }), updateDraft);
router.post('/:id/send', validateRequest({ params: schemas.taskParams, body: schemas.sendEmail }), approveAndSendEmail);
router.post('/:id/reject', validateRequest({ params: schemas.taskParams, body: schemas.reject }), rejectDraft);
router.delete('/:id', validateRequest({ params: schemas.taskParams }), deleteDraft);

module.exports = router;

