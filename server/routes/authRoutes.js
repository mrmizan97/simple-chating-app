import express from 'express';
const router = express.Router();
import { register, login, profile, logout, validate, refresh } from '../controllers/authController.js'; // ✅ .js extension

import validateRequest from '../middlewares/validateRequest.js';
import { registerSchema } from '../requests/register.request.js';
import { authMiddleware } from '../middlewares/authMiddleware.js';
import groupController from '../controllers/groupController.js';

router.post('/register', validateRequest(registerSchema), register);
router.post('/login', login);
router.get('/profile', authMiddleware, profile);
router.get('/validate', authMiddleware, validate);
router.post('/refresh', refresh);
router.post('/logout', authMiddleware, logout);

// All routes are protected
router.use(authMiddleware);
 
// ─── Group Routes ─────────────────────────────────────────────────────────────
router.post('/groups',groupController.create); 
router.get('/groups',groupController. myGroups);  
router.get('/groups/:id', groupController.show);
router.post('/groups/:id/members',groupController.addGroupMember);  
router.delete('/groups/:id/members/:userId', groupController.removeGroupMember);
 
// ─── Message Routes ───────────────────────────────────────────────────────────
router.post('/groups/:groupId/messages',            sendToGroup);      // send to group
router.get('/groups/:groupId/messages',             groupMessages);    // get group messages
router.post('/messages/:userId',                    sendToUser);       // send direct message
router.get('/messages/:userId',                     directMessages);   // get direct messages

export default router;
