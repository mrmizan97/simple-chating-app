import path from 'path';
import { fileURLToPath } from 'url';
import messageService from '../services/messageService.js';
import { errorResponse, successResponse } from '../utils/response.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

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

    // ─── Send Audio (Voice) Message ──────────────────────────────────────────
    // Accepts a multipart upload with field `audio` and form fields
    // `groupId` or `receiverId`. Returns the saved message; the transcript
    // arrives later via the `transcript_ready` socket event.
    sendAudio = async (req, res) => {
        try {
            if (!req.file) {
                return errorResponse(res, 'Audio file is required', 400);
            }
            const groupId = req.body.groupId ? Number(req.body.groupId) : null;
            const receiverId = req.body.receiverId ? Number(req.body.receiverId) : null;
            if (!groupId && !receiverId) {
                return errorResponse(res, 'groupId or receiverId required', 400);
            }

            // The browser reaches the file at `/uploads/audio/<filename>` so
            // we store that public path on the row, not the disk path.
            const publicPath = `/uploads/audio/${req.file.filename}`;
            const absolutePath = req.file.path;

            const message = await messageService.sendAudioMessage({
                senderId: req.user.id,
                groupId,
                receiverId,
                absoluteFilePath: absolutePath,
                publicPath,
                mimeType: req.file.mimetype,
            });

            const io = req.app.get('io');
            if (io) {
                if (groupId) io.to(`group_${groupId}`).emit('group_message', message);
                else if (receiverId) {
                    io.to(`user_${receiverId}`)
                      .to(`user_${req.user.id}`)
                      .emit('direct_message', message);
                }
                // Kick transcription with `io` so it can emit transcript_ready.
                // Done out-of-band so the HTTP response returns immediately.
                messageService
                  .transcribeAndUpdate(message.id, absolutePath, req.file.mimetype, io)
                  .catch(() => {});
            }

            return successResponse(res, 'Voice message sent', { message }, 201);
        } catch (error) {
            const status = error.status ?? 500;
            return errorResponse(res, error.message || 'Failed to send voice message', status);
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
