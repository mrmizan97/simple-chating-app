import express from 'express';
const router = express.Router();
// import groupController from "../controllers/groupController";
import validate from "../utils/validator.js";
import { addMemberSchema, createGroupSchema } from "../validators/groupValidator.js";
import { authenticate } from '../middlewares/authMiddleware.js';
import groupController from '../controllers/groupController.js';

// ─── Group Routes ─────────────────────────────────────────────────────────────
router.post('/groups',authenticate, validate(createGroupSchema), groupController.create); 
router.get('/groups',authenticate, groupController. myGroups);  
router.get('/groups/:id',authenticate, groupController.show);
router.post('/groups/:id/members',authenticate, validate(addMemberSchema), groupController.addGroupMember);  
router.delete('/groups/:id/members/:userId',authenticate, groupController.removeGroupMember);


export default  router;