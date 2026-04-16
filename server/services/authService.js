import { User } from '../models/User.js';
import { Op } from 'sequelize';
import jwt from 'jsonwebtoken';

class AuthService {

    // ─── Token ────────────────────────────────────────────────────────────────
    generateToken = (user) => {
        return jwt.sign(
            { id: user.id, username: user.username },
            process.env.JWT_SECRET,
            { expiresIn: '7d' }
        );
    };

    generateRefreshToken = (user) => {
        return jwt.sign(
            { id: user.id },
            process.env.JWT_REFRESH_SECRET,
            { expiresIn: '7d' }
        );
    };

    verifyRefreshToken = (token) => {
        return jwt.verify(token, process.env.JWT_REFRESH_SECRET);
    };

    // ─── Register ─────────────────────────────────────────────────────────────
    checkUserExists = async (email, username) => {
        const existing = await User.findOne({
            where: { [Op.or]: [{ email }, { username }] },
            attributes: ['email', 'username'],
        });

        if (!existing) return null;
        return existing.email === email ? 'email' : 'username';
    };

    createUser = async ({ username, email, password }) => {
        const user = await User.create({ username, email, password });
        return {
            id: user.id,
            username: user.username,
            email: user.email,
            avatar: user.avatar
        };
    };

    // ─── Login ────────────────────────────────────────────────────────────────
    findUserByEmail = async (email) => {
        return User.findOne({ where: { email } });
    };

    authenticateUser = async (email, password) => {
        const user = await this.findUserByEmail(email);

        if (!user) {
            const err = new Error('Invalid credentials');
            err.status = 401;
            throw err;
        }

        const isValid = await user.comparePassword(password);
        if (!isValid) {
            const err = new Error('Invalid credentials');
            err.status = 401;
            throw err;
        }

        await user.update({ isOnline: true });

        const token = this.generateToken(user);
        const refreshToken = this.generateRefreshToken(user);

        return {
            token, refreshToken,
            user: {
                id: user.id,
                username: user.username,
                email: user.email,
            },
        };
    };

    getUserById = async (userId) => {
        const user = await User.findOne({
            where: { id: userId },
            attributes: ['id', 'username', 'email', 'isOnline', 'avatar','createdAt'],
        });

        if (!user) {
            const err = new Error('User not found');
            err.status = 404;
            throw err;
        }

        return user;
    };

    // ─── List Users (excluding self) ──────────────────────────────────────────
    listUsers = async (excludeUserId) => {
        return User.findAll({
            where: { id: { [Op.ne]: excludeUserId } },
            attributes: ['id', 'username', 'email', 'avatar','isOnline'],
            order: [['username', 'ASC']],
        });
    };

    // ─── Update Avatar ─────────────────────────────────────────────────────
    updateAvatar = async (userId, avatarUrl) => {
        await User.update({ avatar: avatarUrl }, { where: { id: userId } });
    };

    // ─── Logout ───────────────────────────────────────────────────────────────
    deactivateUser = async (userId) => {
        await User.update({ isOnline: false }, { where: { id: userId } });
    };
}

export default new AuthService();