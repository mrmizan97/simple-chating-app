import { Group, GroupMember } from '../models/Group.js';
import { User } from '../models/User.js';

class GroupService {

    // ─── Create Group ─────────────────────────────────────────────────────────
    createGroup = async ({ name, description, memberIds, createdBy }) => {
        const group = await Group.create({ name, description, createdBy });

        await GroupMember.create({ groupId: group.id, userId: createdBy, role: 'admin' });

        if (memberIds && memberIds.length > 0) {
            const members = memberIds
                .filter(id => id !== createdBy)
                .map(userId => ({ groupId: group.id, userId, role: 'member' }));

            await GroupMember.bulkCreate(members);
        }

        return this.getGroupById(group.id);
    };

    // ─── Get Group ────────────────────────────────────────────────────────────
    getGroupById = async (groupId) => {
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

    // ─── Get User's Groups ────────────────────────────────────────────────────
    getUserGroups = async (userId) => {
        const memberships = await GroupMember.findAll({
            where: { userId },
            attributes: ['groupId'],
        });
        const groupIds = memberships.map((m) => m.groupId);
        if (groupIds.length === 0) return [];

        return Group.findAll({
            where: { id: groupIds },
            include: [
                {
                    model: User,
                    as: 'creator',
                    attributes: ['id', 'username'],
                },
            ],
            order: [['createdAt', 'DESC']],
        });
    };

    // ─── Add Member ───────────────────────────────────────────────────────────
    addMember = async (groupId, userIds) => {
        const results = { added: [], alreadyExists: [] };

        for (const userId of userIds) {
            const exists = await GroupMember.findOne({ where: { groupId, userId } });
            if (exists) {
                results.alreadyExists.push(userId);
                continue;
            }
            await GroupMember.create({ groupId, userId, role: 'member' });
            results.added.push(userId);
        }

        if (results.added.length === 0) {
            const err = new Error('All users are already members');
            err.status = 409;
            throw err;
        }

        return results;
    };

    // ─── Remove Member ────────────────────────────────────────────────────────
    removeMember = async (groupId, userId) => {
        const member = await GroupMember.findOne({ where: { groupId, userId } });
        if (!member) {
            const err = new Error('User is not a member of this group');
            err.status = 404;
            throw err;
        }
        await member.destroy();
    };

    // ─── Check Membership ─────────────────────────────────────────────────────
    isMember = async (groupId, userId) => {
        const member = await GroupMember.findOne({ where: { groupId, userId } });
        return !!member;
    };
}

export default new GroupService();