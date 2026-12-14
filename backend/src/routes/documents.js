const express = require('express');
const multer = require('multer');
const { authenticate } = require('../middleware/auth');
const { validateRequest } = require('../middleware/validateRequest');
const { schemas } = require('../middleware/requestSchemas');
const { uploadDocument, listDocuments, removeDocument } = require('../controllers/documentController');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB max
});

const router = express.Router();
router.use(authenticate);

router.get('/', listDocuments);
router.post('/', upload.single('file'), uploadDocument);
router.delete('/:id', validateRequest({ params: schemas.taskParams }), removeDocument);

module.exports = router;
