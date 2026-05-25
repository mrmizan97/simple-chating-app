import express from 'express';
const router = express.Router();
import validate from "../utils/validator.js";
import { authenticate } from '../middlewares/authMiddleware.js';
import { uploadAudio } from '../middlewares/upload.js';
import messageController from '../controllers/messageController.js';
import { sendMessageSchema } from '../validators/messageValidator.js';

// ─── Message Routes ───────────────────────────────────────────────────────────
router.use(authenticate)
router.post('/messages', authenticate, validate(sendMessageSchema), messageController.sendMessage);
// Voice message — multipart with `audio` field; auto-transcribes server-side.
router.post('/messages/audio', authenticate, uploadAudio, messageController.sendAudio);
router.get('/groups/:groupId/messages', messageController.getGroupMessages);
router.post('/messages/:userId',       messageController.sendDirectMessage);
router.get('/messages/:userId',         messageController.getDirectMessages);

export default  router;