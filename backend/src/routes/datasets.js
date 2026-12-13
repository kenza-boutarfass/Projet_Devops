const express = require('express');
const multer = require('multer');
const {
  listDatasets,
  getDataset,
  ingestDataset,
  attachSample,
} = require('../controllers/datasetController');
const { authenticate } = require('../middleware/auth');
const { validateRequest } = require('../middleware/validateRequest');
const { schemas } = require('../middleware/requestSchemas');

const router = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // limite 10MB
});

router.use(authenticate);

router.get('/:projectId/datasets', validateRequest({ params: schemas.projectIdParams }), listDatasets);
router.get('/:projectId/datasets/:datasetId', validateRequest({ params: schemas.datasetParams }), getDataset);
router.post('/:projectId/datasets/upload', upload.single('file'), validateRequest({
  params: schemas.projectIdParams,
  body: schemas.uploadDataset,
}), ingestDataset);
router.post('/:projectId/datasets/sample', validateRequest({
  params: schemas.projectIdParams,
  body: schemas.sampleDataset,
}), attachSample);

module.exports = router;
