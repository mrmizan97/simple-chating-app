import {
    sendGroupMessage,
    sendDirectMessage,
    getGroupMessages,
    getDirectMessages,
} from '../services/messageService.js';
import { errorResponse, successResponse } from '../utils/response.js';

// ─── Send Group Message ───────────────────────────────────────────────────────
export const sendToGroup = async (req, res) => {
    try {
        const { content } = req.body;
        const groupId = req.params.groupId;

        if (!content) {
            return errorResponse(res, 'Message content is required', 400);
        }

        const message = await sendGroupMessage({
            senderId: req.user.id,
            groupId,
            content,
        });

        return successResponse(res, 'Message sent successfully', { message }, 201);

    } catch (error) {
        const status = error.status ?? 500;
        console.error('Send group message error:', error);
        return errorResponse(res, error.message || 'Failed to send message', status);
    }
};

// ─── Send Direct Message ──────────────────────────────────────────────────────
export const sendToUser = async (req, res) => {
    try {
        const { content } = req.body;
        const receiverId = req.params.userId;

        if (!content) {
            return errorResponse(res, 'Message content is required', 400);
        }

        const message = await sendDirectMessage({
            senderId: req.user.id,
            receiverId,
            content,
        });

        return successResponse(res, 'Message sent successfully', { message }, 201);

    } catch (error) {
        const status = error.status ?? 500;
        console.error('Send direct message error:', error);
        return errorResponse(res, error.message || 'Failed to send message', status);
    }
};

// ─── Get Group Messages ───────────────────────────────────────────────────────
export const groupMessages = async (req, res) => {
    try {
        const { page, limit } = req.query;

        const result = await getGroupMessages({
            groupId: req.params.groupId,
            senderId: req.user.id,
            page: parseInt(page) || 1,
            limit: parseInt(limit) || 20,
        });

        return successResponse(res, 'Messages fetched successfully', result);

    } catch (error) {
        const status = error.status ?? 500;
        console.error('Get group messages error:', error);
        return errorResponse(res, error.message || 'Failed to fetch messages', status);
    }
};

// ─── Get Direct Messages ──────────────────────────────────────────────────────
export const directMessages = async (req, res) => {
    try {
        const { page, limit } = req.query;

        const result = await getDirectMessages({
            senderId: req.user.id,
            receiverId: req.params.userId,
            page: parseInt(page) || 1,
            limit: parseInt(limit) || 20,
        });

        return successResponse(res, 'Messages fetched successfully', result);

    } catch (error) {
        const status = error.status ?? 500;
        console.error('Get direct messages error:', error);
        return errorResponse(res, error.message || 'Failed to fetch messages', status);
    }
};