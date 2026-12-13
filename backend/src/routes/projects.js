const express = require('express');
const {
  listProjects,
  getProject,
  createProject,
  updateProject,
  deleteProject,
} = require('../controllers/projectController');
const { authenticate } = require('../middleware/auth');
const { validateRequest } = require('../middleware/validateRequest');
const { schemas } = require('../middleware/requestSchemas');

const router = express.Router();

// Toutes les routes de projets nécessitent d'être connecté
router.use(authenticate);

router.get('/', listProjects);
router.post('/', validateRequest({ body: schemas.createProject }), createProject);
router.get('/:id', validateRequest({ params: schemas.projectParams }), getProject);
router.put('/:id', validateRequest({
  params: schemas.projectParams,
  body: schemas.updateProject,
}), updateProject);
router.delete('/:id', validateRequest({ params: schemas.projectParams }), deleteProject);

module.exports = router;
