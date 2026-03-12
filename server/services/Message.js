import { Message } from '../models/Message.js';
import { User } from '../models/User.js';
import { isMember } from './groupService.js';
import { Op } from 'sequelize';

// ─── Send Group Message ───────────────────────────────────────────────────────
export const sendGroupMessage = async ({ senderId, groupId, content }) => {
    // Check sender is a member
    const memberCheck = await isMember(groupId, senderId);
    if (!memberCheck) {
        const err = new Error('You are not a member of this group');
        err.status = 403;
        throw err;
    }

    const message = await Message.create({
        senderId,
        groupId,
        content,
        type: 'group',
    });

    return getMessageById(message.id);
};

// ─── Send Direct Message ──────────────────────────────────────────────────────
export const sendDirectMessage = async ({ senderId, receiverId, content }) => {
    if (senderId === receiverId) {
        const err = new Error('Cannot send message to yourself');
        err.status = 400;
        throw err;
    }

    // Check receiver exists
    const receiver = await User.findByPk(receiverId);
    if (!receiver) {
        const err = new Error('Receiver not found');
        err.status = 404;
        throw err;
    }

    const message = await Message.create({
        senderId,
        receiverId,
        content,
        type: 'direct',
    });

    return getMessageById(message.id);
};

// ─── Get Message By Id ────────────────────────────────────────────────────────
export const getMessageById = async (messageId) => {
    return Message.findOne({
        where: { id: messageId },
        include: [
            { model: User, as: 'sender', attributes: ['id', 'username'] },
            { model: User, as: 'receiver', attributes: ['id', 'username'] },
        ],
    });
};

// ─── Get Group Messages ───────────────────────────────────────────────────────
export const getGroupMessages = async ({ groupId, senderId, page = 1, limit = 20 }) => {
    // Check sender is a member
    const memberCheck = await isMember(groupId, senderId);
    if (!memberCheck) {
        const err = new Error('You are not a member of this group');
        err.status = 403;
        throw err;
    }

    const offset = (page - 1) * limit;

    const { count, rows } = await Message.findAndCountAll({
        where: { groupId, type: 'group' },
        include: [
            { model: User, as: 'sender', attributes: ['id', 'username'] },
        ],
        order: [['createdAt', 'DESC']],
        limit,
        offset,
    });

    return {
        messages: rows.reverse(), // oldest first
        total: count,
        page,
        totalPages: Math.ceil(count / limit),
    };
};

// ─── Get Direct Messages ──────────────────────────────────────────────────────
export const getDirectMessages = async ({ senderId, receiverId, page = 1, limit = 20 }) => {
    const offset = (page - 1) * limit;

    const { count, rows } = await Message.findAndCountAll({
        where: {
            type: 'direct',
            [Op.or]: [
                { senderId, receiverId },
                { senderId: receiverId, receiverId: senderId },
            ],
        },
        include: [
            { model: User, as: 'sender', attributes: ['id', 'username'] },
            { model: User, as: 'receiver', attributes: ['id', 'username'] },
        ],
        order: [['createdAt', 'DESC']],
        limit,
        offset,
    });

    // Mark messages as read
    await Message.update(
        { isRead: true },
        {
            where: {
                senderId: receiverId,
                receiverId: senderId,
                isRead: false,
            },
        }
    );

    return {
        messages: rows.reverse(), // oldest first
        total: count,
        page,
        totalPages: Math.ceil(count / limit),
    };
};