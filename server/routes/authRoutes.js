import express from 'express';
const router = express.Router();
import { register, login, profile, logout, validate, refresh } from '../controllers/authController.js'; // ✅ .js extension

import validateRequest from '../middlewares/validateRequest.js';
import { registerSchema } from '../requests/register.request.js';
import { authMiddleware } from '../middlewares/authMiddleware.js';

router.post('/register', validateRequest(registerSchema), register);
router.post('/login', login);
router.get('/profile', authMiddleware, profile);
router.get('/validate', authMiddleware, validate);
router.post('/refresh', refresh);
router.post('/logout', authMiddleware, logout);

export default router;
