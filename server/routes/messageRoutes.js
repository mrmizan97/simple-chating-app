import express from 'express';
const router = express.Router();
import validate from "../utils/validator.js";
import { authenticate } from '../middlewares/authMiddleware.js';
import messageController from '../controllers/messageController.js';
import { sendMessageSchema } from '../validators/messageValidator.js';

// ─── Message Routes ───────────────────────────────────────────────────────────
router.use(authenticate)
router.post('/messages', authenticate, validate(sendMessageSchema), messageController.sendMessage);
router.get('/groups/:groupId/messages', groupMessages);    
router.post('/messages/:userId',        sendToUser);       
router.get('/messages/:userId',         directMessages); 

export default  router;