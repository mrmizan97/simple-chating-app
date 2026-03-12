import { verifyRefreshToken } from '../services/authService.js';
import { checkUserExists, createUser, authenticateUser, deactivateUser, getUserById } from '../services/authService.js';
import { errorResponse, successResponse, validateResponse } from '../utils/response.js';
import { addRefreshToBlacklist, addToBlacklist, isRefreshBlacklisted } from '../utils/tokenBlacklist.js';

// ─── Register ─────────────────────────────────────────────────────────────────

export const register = async (req, res) => {
    try {
        const { username, email, password } = req.body;

        const conflictField = await checkUserExists(email, username);
        if (conflictField) {
            return validateResponse(res, { errors: { [conflictField]: 'Already exists' } }, 422);
        }

        const user = await createUser({ username, email, password });

        return successResponse(res, 'User registered successfully', { user }, 201);

    } catch (error) {
        console.error('Registration error:', error);
        return errorResponse(res, 'Registration failed', 500);
    }
};

// ─── Login ────────────────────────────────────────────────────────────────────

export const login = async (req, res) => {
    try {
        const { email, password } = req.body;

        if (!email || !password) {
            return errorResponse(res, 'Email and password are required', 400);
        }

const { token, refreshToken, user } = await authenticateUser(email, password);

        return successResponse(res, 'Login successful', { token,refreshToken, user });

    } catch (error) {
        const status = error.status ?? 500;
        const message = status === 401 ? error.message : 'Login failed';
        console.error('Login error:', error);
        return errorResponse(res, message, status);
    }
};

export const validate = async (req, res) => {
    return successResponse(res, 'Token is valid', { user: req.user });
}

// ─── Refresh — issue new access token ────────────────────────────────────────
export const refresh = async (req, res) => {
    try {
        const { token } = req.body;

        if (!token) {
            return errorResponse(res, 'Refresh token required', 400);
        }

        // Check if refresh token is blacklisted
        if (isRefreshBlacklisted(token)) {
            return errorResponse(res, 'Refresh token is invalid, please login again', 401);
        }

        // Verify refresh token
        const decoded = verifyRefreshToken(token);

        // Get user
        const user = await getUserById(decoded.id);

        // Generate new access token
        const newToken = generateToken(user);

        return successResponse(res, 'Token refreshed', { token: newToken });

    } catch (error) {
        if (error.name === 'TokenExpiredError') {
            return errorResponse(res, 'Refresh token expired, please login again', 401);
        }
        console.error('Refresh error:', error);
        return errorResponse(res, 'Invalid refresh token', 401);
    }
};
export const profile = async (req, res) => {
    try {
        const user = await getUserById(req.user.id);
        return successResponse(res, 'Profile fetched successfully', { user });
    } catch (error) {
        const status = error.status ?? 500;
        console.error('Profile error:', error);
        return errorResponse(res, error.message || 'Failed to fetch profile', status);
    }
};
// ─── Logout ───────────────────────────────────────────────────────────────────

export const logout = async (req, res) => {
    try {
        const token = req.headers.authorization.split(' ')[1];
        // Blacklist the token
        addToBlacklist(token);
        if (refreshToken) {
            addRefreshToBlacklist(refreshToken);
        }
        // req.user is set by your auth middleware after verifying the JWT
        await deactivateUser(req.user.id);
        return successResponse(res, 'Logged out successfully');
    } catch (error) {
        console.error('Logout error:', error);
        return errorResponse(res, 'Logout failed', 500);
    }
};

// export { register, login, logout };