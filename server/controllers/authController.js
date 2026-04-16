import authService from '../services/authService.js';
import { errorResponse, successResponse, validateResponse } from '../utils/response.js';
import { addRefreshToBlacklist, addToBlacklist, isRefreshBlacklisted } from '../utils/tokenBlacklist.js';

class AuthController {

    // ─── Register ─────────────────────────────────────────────────────────────
    register = async (req, res) => {
        try {
            const { username, email, password } = req.body;

            const conflictField = await authService.checkUserExists(email, username);
            if (conflictField) {
                return validateResponse(res, { errors: { [conflictField]: 'Already exists' } }, 422);
            }

            const user = await authService.createUser({ username, email, password });

            return successResponse(res, 'User registered successfully', { user }, 201);

        } catch (error) {
            console.error('Registration error:', error);
            return errorResponse(res, 'Registration failed', 500);
        }
    };

    // ─── Login ────────────────────────────────────────────────────────────────
    login = async (req, res) => {
        try {
            const { email, password } = req.body;

            if (!email || !password) {
                return errorResponse(res, 'Email and password are required', 400);
            }

            const { token, refreshToken, user } = await authService.authenticateUser(email, password);

            return successResponse(res, 'Login successful', { token, refreshToken, user });

        } catch (error) {
            const status = error.status ?? 500;
            const message = status === 401 ? error.message : 'Login failed';
            console.error('Login error:', error);
            return errorResponse(res, message, status);
        }
    };

    // ─── Validate ─────────────────────────────────────────────────────────────
    validate = async (req, res) => {
        return successResponse(res, 'Token is valid', { user: req.user });
    };

    // ─── Refresh ──────────────────────────────────────────────────────────────
    refresh = async (req, res) => {
        try {
            const { refreshToken } = req.body;

            if (!refreshToken) {
                return errorResponse(res, 'Refresh token required', 400);
            }

            if (isRefreshBlacklisted(refreshToken)) {
                return errorResponse(res, 'Refresh token is invalid, please login again', 401);
            }

            const decoded = authService.verifyRefreshToken(refreshToken);
            const user = await authService.getUserById(decoded.id);
            const newToken = authService.generateToken(user);

            return successResponse(res, 'Token refreshed', { token: newToken });

        } catch (error) {
            if (error.name === 'TokenExpiredError') {
                return errorResponse(res, 'Refresh token expired, please login again', 401);
            }
            console.error('Refresh error:', error);
            return errorResponse(res, 'Invalid refresh token', 401);
        }
    };

    // ─── Profile ──────────────────────────────────────────────────────────────
    profile = async (req, res) => {
        try {
            const user = await authService.getUserById(req.user.id);
            return successResponse(res, 'Profile fetched successfully', { user });
        } catch (error) {
            const status = error.status ?? 500;
            console.error('Profile error:', error);
            return errorResponse(res, error.message || 'Failed to fetch profile', status);
        }
    };

    // ─── List Users ───────────────────────────────────────────────────────────
    listUsers = async (req, res) => {
        try {
            const users = await authService.listUsers(req.user.id);
            return successResponse(res, 'Users fetched', { users });
        } catch (error) {
            console.error('List users error:', error);
            return errorResponse(res, 'Failed to fetch users', 500);
        }
    };

    // ─── Upload Avatar ─────────────────────────────────────────────────────
    uploadAvatar = async (req, res) => {
        try {
            if (!req.file) {
                return errorResponse(res, 'No file uploaded', 400);
            }
            const avatarUrl = `/uploads/avatars/${req.file.filename}`;
            await authService.updateAvatar(req.user.id, avatarUrl);
            return successResponse(res, 'Avatar uploaded', { avatar: avatarUrl });
        } catch (error) {
            console.error('Upload avatar error:', error);
            return errorResponse(res, 'Failed to upload avatar', 500);
        }
    };

    // ─── Logout ───────────────────────────────────────────────────────────────
    logout = async (req, res) => {
        try {
            const token = req.headers.authorization.split(' ')[1];
            addToBlacklist(token);
            if (refreshToken) {
                addRefreshToBlacklist(refreshToken);
            }
            await authService.deactivateUser(req.user.id);
            return successResponse(res, 'Logged out successfully');
        } catch (error) {
            console.error('Logout error:', error);
            return errorResponse(res, 'Logout failed', 500);
        }
    };
}

export default new AuthController();