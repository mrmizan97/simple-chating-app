import Joi from 'joi';

export const sendMessageSchema = Joi.object({
    content:    Joi.string().min(1).max(5000).required().messages({
        'string.empty': 'Message content cannot be empty',
        'any.required': 'Message content is required',
    }),
    groupId:    Joi.number().optional(),
    receiverId: Joi.number().optional(),
}).or('groupId', 'receiverId')   // at least one required
  .oxor('groupId', 'receiverId') // but not both
  .messages({
    'object.missing': 'Either groupId or receiverId is required',
    'object.oxor':    'Cannot send to both group and receiver at the same time',
});