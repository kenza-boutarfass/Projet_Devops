const express = require('express');
const {
  getQualityReport,
  downloadReportMarkdown,
  downloadReportJson,
  submitProfessorFeedback,
} = require('../controllers/reportController');
const { authenticate } = require('../middleware/auth');
const { validateRequest } = require('../middleware/validateRequest');
const { schemas } = require('../middleware/requestSchemas');

const router = express.Router();

router.use(authenticate);

// Obtenir le rapport de qualité consolidé
router.get('/:projectId/report', validateRequest({ params: schemas.projectIdParams }), getQualityReport);

// Exporter le rapport au format Markdown (.md)
router.get('/:projectId/report/export/md', validateRequest({ params: schemas.projectIdParams }), downloadReportMarkdown);

// Exporter le payload JSON pour CI/CD (.json)
router.get('/:projectId/report/export/json', validateRequest({ params: schemas.projectIdParams }), downloadReportJson);

// Soumettre un retour d'évaluation par un professeur superviseur
router.post('/:projectId/report/feedback', validateRequest({
  params: schemas.projectIdParams,
  body: schemas.feedback,
}), submitProfessorFeedback);

module.exports = router;
