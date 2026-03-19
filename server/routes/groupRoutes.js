import express from 'express';
const router = express.Router();
// import groupController from "../controllers/groupController";
import validate from "../utils/validator.js";
import { addMemberSchema, createGroupSchema } from "../validators/groupValidator.js";
import { authenticate } from '../middlewares/authMiddleware.js';
import groupController from '../controllers/groupController.js';

// ─── Group Routes ─────────────────────────────────────────────────────────────
router.use(authenticate)
router.post('/groups', validate(createGroupSchema), groupController.create); 
router.get('/groups', groupController. myGroups);  
router.get('/groups/:id', groupController.show);
router.post('/groups/:id/members', validate(addMemberSchema), groupController.addGroupMember);  
router.delete('/groups/:id/members/:userId', groupController.removeGroupMember);


export default  router;