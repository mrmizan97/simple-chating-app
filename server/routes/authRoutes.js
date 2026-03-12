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

// All routes are protected
router.use(authMiddleware);
 
// ─── Group Routes ─────────────────────────────────────────────────────────────
router.post('/groups',                              create);           // create group
router.get('/groups',                               myGroups);         // get my groups
router.get('/groups/:id',                           show);             // get group details
router.post('/groups/:id/members',                  addGroupMember);   // add member
router.delete('/groups/:id/members/:userId',        removeGroupMember);// remove member
 
// ─── Message Routes ───────────────────────────────────────────────────────────
router.post('/groups/:groupId/messages',            sendToGroup);      // send to group
router.get('/groups/:groupId/messages',             groupMessages);    // get group messages
router.post('/messages/:userId',                    sendToUser);       // send direct message
router.get('/messages/:userId',                     directMessages);   // get direct messages

export default router;
