import messageService from '../services/messageService.js';
import { errorResponse, successResponse } from '../utils/response.js';

class MessageController {

    // ─── Send Message (group or direct via body) ──────────────────────────────
    sendMessage = async (req, res) => {
        try {
            const { content, groupId, receiverId } = req.body;
            const message = await messageService.sendMessage({
                senderId: req.user.id,
                groupId: groupId ?? null,
                receiverId: receiverId ?? null,
                content,
            });

            const io = req.app.get('io');
            if (io && receiverId) {
                io.to(`user_${receiverId}`)
                  .to(`user_${req.user.id}`)
                  .emit('direct_message', message);
            } else if (io && groupId) {
                io.to(`group_${groupId}`).emit('group_message', message);
            }

            return successResponse(res, 'Message sent successfully', { message }, 201);
        } catch (error) {
            const status = error.status ?? 500;
            return errorResponse(res, error.message || 'Failed to send message', status);
        }
    };

    // ─── Send Direct Message (receiver from URL param) ────────────────────────
    sendDirectMessage = async (req, res) => {
        try {
            const receiverId = Number(req.params.userId);
            const { content } = req.body;
            const message = await messageService.sendMessage({
                senderId: req.user.id,
                receiverId,
                content,
            });

            const io = req.app.get('io');
            if (io) {
                io.to(`user_${receiverId}`)
                  .to(`user_${req.user.id}`)
                  .emit('direct_message', message);
            }

            return successResponse(res, 'Message sent successfully', { message }, 201);
        } catch (error) {
            const status = error.status ?? 500;
            return errorResponse(res, error.message || 'Failed to send message', status);
        }
    };

    // ─── Get Direct Messages with a user ──────────────────────────────────────
    getDirectMessages = async (req, res) => {
        try {
            const receiverId = Number(req.params.userId);
            const { page = 1, limit = 50 } = req.query;
            const data = await messageService.getDirectMessages({
                senderId: req.user.id,
                receiverId,
                page: Number(page),
                limit: Number(limit),
            });
            return successResponse(res, 'Messages fetched', data);
        } catch (error) {
            const status = error.status ?? 500;
            return errorResponse(res, error.message || 'Failed to fetch messages', status);
        }
    };

    // ─── Get Group Messages ───────────────────────────────────────────────────
    getGroupMessages = async (req, res) => {
        try {
            const groupId = Number(req.params.groupId);
            const { page = 1, limit = 50 } = req.query;
            const data = await messageService.getGroupMessages({
                groupId,
                senderId: req.user.id,
                page: Number(page),
                limit: Number(limit),
            });
            return successResponse(res, 'Messages fetched', data);
        } catch (error) {
            const status = error.status ?? 500;
            return errorResponse(res, error.message || 'Failed to fetch messages', status);
        }
    };
}

export default new MessageController();
