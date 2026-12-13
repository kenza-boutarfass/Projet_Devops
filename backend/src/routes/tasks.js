const express = require('express');
const {
  listTasks,
  getTask,
  createTask,
  updateTask,
  startTask,
  completeTask,
  deleteTask,
  addChecklist,
} = require('../controllers/tasksController');
const { authenticate } = require('../middleware/auth');
const { validateRequest } = require('../middleware/validateRequest');
const { schemas } = require('../middleware/requestSchemas');

const router = express.Router();
router.use(authenticate);

router.get('/', validateRequest({ query: schemas.taskListQuery }), listTasks);
router.post('/', validateRequest({ body: schemas.createTask }), createTask);
router.get('/:id', validateRequest({ params: schemas.taskParams }), getTask);
router.patch('/:id', validateRequest({ params: schemas.taskParams, body: schemas.updateTask }), updateTask);
router.delete('/:id', validateRequest({ params: schemas.taskParams }), deleteTask);
router.post('/:id/start', validateRequest({ params: schemas.taskParams }), startTask);
router.post('/:id/complete', validateRequest({ params: schemas.taskParams }), completeTask);
router.post('/:id/checklist', validateRequest({ params: schemas.taskParams, body: schemas.optionalChecklist }), addChecklist);

module.exports = router;