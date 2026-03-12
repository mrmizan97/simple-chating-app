import { Group, GroupMember } from '../models/Group.js';
import { User } from '../models/User.js';

// ─── Create Group ─────────────────────────────────────────────────────────────
export const createGroup = async ({ name, description, memberIds, createdBy }) => {
    // Create the group
    const group = await Group.create({ name, description, createdBy });

    // Add creator as admin
    await GroupMember.create({ groupId: group.id, userId: createdBy, role: 'admin' });

    // Add other members
    if (memberIds && memberIds.length > 0) {
        const members = memberIds
            .filter(id => id !== createdBy) // exclude creator (already added)
            .map(userId => ({ groupId: group.id, userId, role: 'member' }));

        await GroupMember.bulkCreate(members);
    }

    return getGroupById(group.id);
};

// ─── Get Group ────────────────────────────────────────────────────────────────
export const getGroupById = async (groupId) => {
    const group = await Group.findOne({
        where: { id: groupId },
        include: [
            {
                model: User,
                as: 'creator',
                attributes: ['id', 'username', 'email'],
            },
            {
                model: User,
                as: 'members',
                attributes: ['id', 'username', 'email', 'isOnline'],
                through: { attributes: ['role'] },
            },
        ],
    });

    if (!group) {
        const err = new Error('Group not found');
        err.status = 404;
        throw err;
    }

    return group;
};

// ─── Get User's Groups ────────────────────────────────────────────────────────
export const getUserGroups = async (userId) => {
    return Group.findAll({
        include: [
            {
                model: User,
                as: 'members',
                where: { id: userId },
                attributes: [],
                through: { attributes: [] },
            },
            {
                model: User,
                as: 'creator',
                attributes: ['id', 'username'],
            },
        ],
    });
};

// ─── Add Member ───────────────────────────────────────────────────────────────
export const addMember = async (groupId, userId) => {
    const exists = await GroupMember.findOne({ where: { groupId, userId } });
    if (exists) {
        const err = new Error('User is already a member');
        err.status = 409;
        throw err;
    }
    return GroupMember.create({ groupId, userId, role: 'member' });
};

// ─── Remove Member ────────────────────────────────────────────────────────────
export const removeMember = async (groupId, userId) => {
    const member = await GroupMember.findOne({ where: { groupId, userId } });
    if (!member) {
        const err = new Error('User is not a member of this group');
        err.status = 404;
        throw err;
    }
    await member.destroy();
};

// ─── Check Membership ─────────────────────────────────────────────────────────
export const isMember = async (groupId, userId) => {
    const member = await GroupMember.findOne({ where: { groupId, userId } });
    return !!member;
};