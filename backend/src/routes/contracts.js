const express = require('express');
const {
  getContract,
  generateContract,
  downloadYaml,
} = require('../controllers/contractController');
const { authenticate } = require('../middleware/auth');
const { validateRequest } = require('../middleware/validateRequest');
const { schemas } = require('../middleware/requestSchemas');

const router = express.Router();

router.use(authenticate);

// Récupérer le contrat actuel du projet
router.get('/:projectId/contract', validateRequest({ params: schemas.projectIdParams }), getContract);

// Générer ou recompiler le contrat de données (Owner uniquement)
router.post('/:projectId/contract/generate', validateRequest({
  params: schemas.projectIdParams,
  body: schemas.generateContract,
}), generateContract);

// Télécharger le fichier YAML brut
router.get('/:projectId/contract/export/yaml', validateRequest({ params: schemas.projectIdParams }), downloadYaml);

module.exports = router;
