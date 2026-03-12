import jwt from 'jsonwebtoken';
import { errorResponse } from '../utils/response.js';
import { isBlacklisted } from '../utils/tokenBlacklist.js';

const authMiddleware = (req, res, next) => {
    try {
        // Get token from header
        const authHeader = req.headers.authorization;

        if (!authHeader || !authHeader.startsWith('Bearer ')) {
            return errorResponse(res, 'No token provided', 401);
        }

        const token = authHeader.split(' ')[1];

        if (isBlacklisted(token)) {
            return errorResponse(res, 'Invalid token, please login again', 401);
        }
        // Verify token
        const decoded = jwt.verify(token, process.env.JWT_SECRET);

        // Attach user to request
        req.user = decoded;

        next();

    } catch (error) {

        if (error.name === 'TokenExpiredError') {
            return errorResponse(res, 'Token expired', 401);
        }
console.log('error', error)
        return errorResponse(res, 'Invalid token', 401);

    }
};

export { authMiddleware };