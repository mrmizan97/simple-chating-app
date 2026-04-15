import groupService from '../services/groupService.js';
import { errorResponse, successResponse } from '../utils/response.js';

class GroupController {

    // ─── Create Group ─────────────────────────────────────────────────────────
    create = async (req, res) => {
        try {
            const { name, description, memberIds } = req.body;

            // if (!name) {
            //     return errorResponse(res, 'Group name is required', 400);
            // }

            const group = await groupService.createGroup({
                name,
                description,
                memberIds: memberIds || [],
                createdBy: req.user.id,
            });

            // Force every member's connected sockets to join the new group room
            // and notify added members (everyone except the creator)
            const io = req.app.get('io');
            if (io) {
                const allMemberIds = [
                    req.user.id,
                    ...(memberIds || []).filter((id) => id !== req.user.id),
                ];
                for (const uid of allMemberIds) {
                    io.in(`user_${uid}`).socketsJoin(`group_${group.id}`);
                }
                for (const uid of (memberIds || []).filter((id) => id !== req.user.id)) {
                    io.to(`user_${uid}`).emit('added_to_group', {
                        group,
                        addedBy: { id: req.user.id, username: req.user.username },
                    });
                }
            }

            return successResponse(res, 'Group created successfully', { group }, 201);

        } catch (error) {
            console.error('Create group error:', error);
            return errorResponse(res, 'Failed to create group', 500);
        }
    };

    // ─── Get Group ────────────────────────────────────────────────────────────
    show = async (req, res) => {
        try {
            const group = await groupService.getGroupById(req.params.id);
            return successResponse(res, 'Group fetched successfully', { group });
        } catch (error) {
            const status = error.status ?? 500;
            return errorResponse(res, error.message || 'Failed to fetch group', status);
        }
    };

    // ─── Get My Groups ────────────────────────────────────────────────────────
    myGroups = async (req, res) => {
        try {
            const groups = await groupService.getUserGroups(req.user.id);
            return successResponse(res, 'Groups fetched successfully', { groups });
        } catch (error) {
            console.error('Get groups error:', error);
            return errorResponse(res, 'Failed to fetch groups', 500);
        }
    };

    // ─── Add Member ───────────────────────────────────────────────────────────
    addGroupMember = async (req, res) => {
        try {
            const { userIds } = req.body;
            const groupId = Number(req.params.id);
            await groupService.addMember(groupId, userIds);

            // Force newly added members' sockets to join the group room +
            // notify each of them that they were added
            const io = req.app.get('io');
            if (io) {
                const group = await groupService.getGroupById(groupId);
                for (const uid of userIds) {
                    io.in(`user_${uid}`).socketsJoin(`group_${groupId}`);
                    io.to(`user_${uid}`).emit('added_to_group', {
                        group,
                        addedBy: { id: req.user.id, username: req.user.username },
                    });
                }
            }

            return successResponse(res, 'Member added successfully');
        } catch (error) {
            const status = error.status ?? 500;
            return errorResponse(res, error.message || 'Failed to add member', status);
        }
    };

    // ─── Remove Member ────────────────────────────────────────────────────────
    removeGroupMember = async (req, res) => {
        try {
            await groupService.removeMember(req.params.id, req.params.userId);
            return successResponse(res, 'Member removed successfully');
        } catch (error) {
            const status = error.status ?? 500;
            return errorResponse(res, error.message || 'Failed to remove member', status);
        }
    };
}

export default new GroupController();