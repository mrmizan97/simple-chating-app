import {
    createGroup,
    getGroupById,
    getUserGroups,
    addMember,
    removeMember,
} from '../services/groupService.js';
import { errorResponse, successResponse } from '../utils/response.js';

// ─── Create Group ─────────────────────────────────────────────────────────────
export const create = async (req, res) => {
    try {
        const { name, description, memberIds } = req.body;

        if (!name) {
            return errorResponse(res, 'Group name is required', 400);
        }

        const group = await createGroup({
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

// ─── Get Group ────────────────────────────────────────────────────────────────
export const show = async (req, res) => {
    try {
        const group = await getGroupById(req.params.id);
        return successResponse(res, 'Group fetched successfully', { group });
    } catch (error) {
        const status = error.status ?? 500;
        return errorResponse(res, error.message || 'Failed to fetch group', status);
    }
};

// ─── Get My Groups ────────────────────────────────────────────────────────────
export const myGroups = async (req, res) => {
    try {
        const groups = await getUserGroups(req.user.id);
        return successResponse(res, 'Groups fetched successfully', { groups });
    } catch (error) {
        console.error('Get groups error:', error);
        return errorResponse(res, 'Failed to fetch groups', 500);
    }
};

// ─── Add Member ───────────────────────────────────────────────────────────────
export const addGroupMember = async (req, res) => {
    try {
        const { userId } = req.body;
        await addMember(req.params.id, userId);
        return successResponse(res, 'Member added successfully');
    } catch (error) {
        const status = error.status ?? 500;
        return errorResponse(res, error.message || 'Failed to add member', status);
    }
};

// ─── Remove Member ────────────────────────────────────────────────────────────
export const removeGroupMember = async (req, res) => {
    try {
        await removeMember(req.params.id, req.params.userId);
        return successResponse(res, 'Member removed successfully');
    } catch (error) {
        const status = error.status ?? 500;
        return errorResponse(res, error.message || 'Failed to remove member', status);
    }
};