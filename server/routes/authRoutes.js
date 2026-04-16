import express from 'express';
const router = express.Router();
import authController from '../controllers/authController.js'; 

import { authenticate } from '../middlewares/authMiddleware.js';
import { loginSchema, registerSchema } from '../validators/userValidator.js';
import validate from '../utils/validator.js';
import { uploadAvatar } from '../middlewares/upload.js';

router.post('/register', validate(registerSchema), authController.register);
router.post('/login',validate(loginSchema), authController.login);
router.get('/profile', authenticate, authController.profile);
router.get('/users', authenticate, authController.listUsers);
router.get('/validate', authenticate, authController.validate);
router.post('/refresh', authController.refresh);
router.post('/logout', authenticate, authController.logout);
router.post('/avatar', authenticate, uploadAvatar, authController.uploadAvatar);

export default router;
