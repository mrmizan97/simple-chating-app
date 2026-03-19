import { validateResponse } from './response.js'; 

const validate = (schema) => { 
    return (req, res, next) => {
        const { error, value } = schema.validate(req.body, {
            abortEarly: false,
            stripUnknown: true
        });
        if (error) {
            const errors = {};
            error.details.forEach((detail) => {
                errors[detail.path[0]] = detail.message;
            });
            return validateResponse(res, errors, 422);
        }
        req.body = value;
        next();
    };
};

export default validate; 