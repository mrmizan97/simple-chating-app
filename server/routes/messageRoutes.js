import express from 'express';
const router = express.Router();
import validate from "../utils/validator.js";
import { authenticate } from '../middlewares/authMiddleware.js';
import messageController from '../controllers/messageController.js';
import { sendMessageSchema } from '../validators/messageValidator.js';

// ─── Message Routes ───────────────────────────────────────────────────────────
router.use(authenticate)
router.post('/messages', authenticate, validate(sendMessageSchema), messageController.sendMessage);
router.get('/groups/:groupId/messages', messageController.getGroupMessages);    
router.post('/messages/:userId',       messageController.sendDirectMessage);       
router.get('/messages/:userId',         messageController.getDirectMessages); 

export default  router;