const express = require('express');
const { register, login, getMe } = require('../controllers/authController');
const { authenticate } = require('../middleware/auth');
const { validateRequest } = require('../middleware/validateRequest');
const { schemas } = require('../middleware/requestSchemas');

const router = express.Router();

router.post('/register', validateRequest({ body: schemas.register }), register);
router.post('/login', validateRequest({ body: schemas.login }), login);
router.get('/me', authenticate, getMe);

module.exports = router;
