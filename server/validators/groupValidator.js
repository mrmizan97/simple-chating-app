import Joi from 'joi';

export const createGroupSchema = Joi.object({
    name:        Joi.string().min(3).max(50).required().messages({
        'string.empty': 'Name is not allowed to be empty',
        'string.min':   'Name must be at least 3 characters',
        'string.max':   'Name must be at most 50 characters',
        'any.required': 'Name is required',
    }),
    description: Joi.string().max(255).optional().allow(''),
    memberIds:   Joi.array().items(Joi.number()).optional(),
});

export const addMemberSchema = Joi.object({
    userIds: Joi.array().items(Joi.number()).min(1).required(),
});