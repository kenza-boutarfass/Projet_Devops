const {
  saveUserDocument,
  listUserDocuments,
  deleteUserDocument,
} = require('../services/documentService');

async function uploadDocument(req, res) {
  if (!req.file) {
    return res.status(400).json({
      success: false,
      message: 'Please attach a file (.pdf, .txt, .md, .csv, or .json)',
    });
  }

  try {
    const document = await saveUserDocument({
      userId: req.user.id,
      role: req.user.role,
      title: req.body?.title || req.file.originalname,
      filename: req.file.originalname,
      mimeType: req.file.mimetype,
      sizeBytes: req.file.size,
      buffer: req.file.buffer,
    });

    return res.status(201).json({ success: true, document });
  } catch (error) {
    const isClientError = /empty|unsupported|no readable|indexable/i.test(error.message);
    return res.status(isClientError ? 400 : 500).json({
      success: false,
      message: error.message || 'Failed to process uploaded document',
    });
  }
}

async function listDocuments(req, res) {
  try {
    const documents = await listUserDocuments(req.user.id);
    return res.json({ success: true, documents });
  } catch (error) {
    console.error('List documents error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve documents' });
  }
}

async function removeDocument(req, res) {
  try {
    const deleted = await deleteUserDocument(req.user.id, req.params.id);
    if (!deleted) {
      return res.status(404).json({ success: false, message: 'Document not found' });
    }
    return res.json({ success: true, deleted });
  } catch (error) {
    console.error('Delete document error:', error);
    return res.status(500).json({ success: false, message: 'Failed to delete document' });
  }
}

module.exports = { uploadDocument, listDocuments, removeDocument };
