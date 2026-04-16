import { Message } from '../models/Message.js';
import { User } from '../models/User.js';
// import { GroupService } from './groupService.js';
import { Op } from 'sequelize';
import groupService from '../services/groupService.js';

export class MessageService {
    groupserv
    // ─── Send Group Message ───────────────────────────────────────────────────
    async sendMessage({ senderId, groupId = null, receiverId = null, content }) {
        if (groupId) {
            // ── Group Message ─────────────────────────────────────────
            const memberCheck = await groupService.isMember(groupId, senderId);
            if (!memberCheck) {
                const err = new Error('You are not a member of this group');
                err.status = 403;
                throw err;
            }
        } else {
            // ── Direct Message ────────────────────────────────────────
            if (senderId === receiverId) {
                const err = new Error('Cannot send message to yourself');
                err.status = 400;
                throw err;
            }

            const receiver = await User.findByPk(receiverId);
            if (!receiver) {
                const err = new Error('Receiver not found');
                err.status = 404;
                throw err;
            }
        }

        const message = await Message.create({
            senderId,
            groupId,
            receiverId,
            content,
            type: groupId ? 'group' : 'direct',
        });

        return this.getMessageById(message.id);
    }

    // ─── Send Direct Message ──────────────────────────────────────────────────
    async sendDirectMessage({ senderId, receiverId, content }) {
        if (senderId === receiverId) {
            const err = new Error('Cannot send message to yourself');
            err.status = 400;
            throw err;
        }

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

        return this.getMessageById(message.id);
    }

    // ─── Get Message By Id ────────────────────────────────────────────────────
    async getMessageById(messageId) {
        return Message.findOne({
            where: { id: messageId },
            include: [
                { model: User, as: 'sender', attributes: ['id', 'username', 'avatar'] },
                { model: User, as: 'receiver', attributes: ['id', 'username', 'avatar'] },
            ],
        });
    }

    // ─── Get Group Messages ───────────────────────────────────────────────────
    async getGroupMessages({ groupId, senderId, page = 1, limit = 20 }) {
        const memberCheck = await groupService.isMember(groupId, senderId);
        if (!memberCheck) {
            const err = new Error('You are not a member of this group');
            err.status = 403;
            throw err;
        }

        const offset = (page - 1) * limit;

        const { count, rows } = await Message.findAndCountAll({
            where: { groupId, type: 'group' },
            include: [
                { model: User, as: 'sender', attributes: ['id', 'username', 'avatar'] },
            ],
            order: [['createdAt', 'DESC']],
            limit,
            offset,
        });

        return {
            messages: rows.reverse(),
            total: count,
            page,
            totalPages: Math.ceil(count / limit),
        };
    }

    // ─── Get Direct Messages ──────────────────────────────────────────────────
    async getDirectMessages({ senderId, receiverId, page = 1, limit = 20 }) {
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
                { model: User, as: 'sender', attributes: ['id', 'username', 'avatar'] },
                { model: User, as: 'receiver', attributes: ['id', 'username', 'avatar'] },
            ],
            order: [['createdAt', 'DESC']],
            limit,
            offset,
        });

        await Message.update(
            { isRead: true },
            {
                where: {
                    senderId: receiverId,
                    receiverId: senderId,
                    isRead: false,
                },
                validate: false,
            }
        );

        return {
            messages: rows.reverse(),
            total: count,
            page,
            totalPages: Math.ceil(count / limit),
        };
    }
}

export default new MessageService();