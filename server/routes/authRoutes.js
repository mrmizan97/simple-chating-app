const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const validateRequest = require('../middlewares/validateRequest');
const registerSchema = require('../requests/register.request');

router.post('/register',validateRequest(registerSchema), authController.register);
router.post('/login', authController.login);

module.exports = router;