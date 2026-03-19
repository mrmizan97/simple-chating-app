import Joi from 'joi';

export const createGroupSchema = Joi.object({
    name:        Joi.string().min(3).max(50).required(),
    description: Joi.string().max(255).optional().allow(''),
    memberIds:   Joi.array().items(Joi.number()).optional(),
});

export const addMemberSchema = Joi.object({
    userId: Joi.number().required(),
});