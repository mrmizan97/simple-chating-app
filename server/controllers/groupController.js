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
            await groupService.addMember(req.params.id, userIds);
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