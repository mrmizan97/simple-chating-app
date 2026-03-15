import express from 'express';
const router = express.Router();
import authController from '../controllers/authController.js'; 

import validateRequest from '../middlewares/validateRequest.js';
import { registerSchema } from '../requests/register.request.js';
import { authMiddleware } from '../middlewares/authMiddleware.js';
import groupController from '../controllers/groupController.js';

router.post('/register', validateRequest(registerSchema), authController.register);
router.post('/login', authController.login);
router.get('/profile', authMiddleware, authController.profile);
router.get('/validate', authMiddleware, authController.validate);
router.post('/refresh', authController.refresh);
router.post('/logout', authMiddleware, authController.logout);

// All routes are protected
router.use(authMiddleware);
 
// ─── Group Routes ─────────────────────────────────────────────────────────────
router.post('/groups', groupController.create); 
router.get('/groups', groupController. myGroups);  
router.get('/groups/:id', groupController.show);
router.post('/groups/:id/members', groupController.addGroupMember);  
router.delete('/groups/:id/members/:userId', groupController.removeGroupMember);
 
// ─── Message Routes ───────────────────────────────────────────────────────────
// router.post('/groups/:groupId/messages',            sendToGroup);      
// router.get('/groups/:groupId/messages',             groupMessages);    
// router.post('/messages/:userId',                    sendToUser);       
// router.get('/messages/:userId',                     directMessages);   

export default router;
