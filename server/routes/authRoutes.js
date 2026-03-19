import express from 'express';
const router = express.Router();
import authController from '../controllers/authController.js'; 

import { authenticate } from '../middlewares/authMiddleware.js';
import { loginSchema, registerSchema } from '../validators/userValidator.js';
import validate from '../utils/validator.js';

router.post('/register', validate(registerSchema), authController.register);
router.post('/login',validate(loginSchema), authController.login);
router.get('/profile', authenticate, authController.profile);
router.get('/validate', authenticate, authController.validate);
router.post('/refresh', authController.refresh);
router.post('/logout', authenticate, authController.logout);

 
// ─── Message Routes ───────────────────────────────────────────────────────────
// router.post('/groups/:groupId/messages',            sendToGroup);      
// router.get('/groups/:groupId/messages',             groupMessages);    
// router.post('/messages/:userId',                    sendToUser);       
// router.get('/messages/:userId',                     directMessages);   

export default router;
