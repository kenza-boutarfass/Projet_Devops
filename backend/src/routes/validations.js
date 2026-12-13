const express = require('express');
const {
  runValidation,
  listValidationRuns,
  getLatestValidationRun,
} = require('../controllers/validationController');
const { authenticate } = require('../middleware/auth');
const { validateRequest } = require('../middleware/validateRequest');
const { schemas } = require('../middleware/requestSchemas');

const router = express.Router();

router.use(authenticate);

// Obtenir la dernière exécution de validation
router.get('/:projectId/validation/latest', validateRequest({ params: schemas.projectIdParams }), getLatestValidationRun);

// Obtenir l'historique complet des validations du projet
router.get('/:projectId/validation/runs', validateRequest({ params: schemas.projectIdParams }), listValidationRuns);

// Déclencher une nouvelle validation contre le contrat (Owner uniquement)
router.post('/:projectId/validation/run', validateRequest({
  params: schemas.projectIdParams,
  body: schemas.runValidation,
}), runValidation);

module.exports = router;
