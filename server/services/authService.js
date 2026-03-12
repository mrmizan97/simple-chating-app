import { User } from '../models/User.js';
import { Op } from 'sequelize';
import jwt from 'jsonwebtoken';

// ─── Token ────────────────────────────────────────────────────────────────────

export const generateToken = (user) => {
    return jwt.sign(
        { id: user.id, username: user.username },
        process.env.JWT_SECRET,
        { expiresIn: '7d' }
    );
};
export const generateRefreshToken = (user) => {
    return jwt.sign(
        { id: user.id },
        process.env.JWT_REFRESH_SECRET,
        { expiresIn: '7d' }
    );
};
// ─── Register ─────────────────────────────────────────────────────────────────

/**
 * Check whether an email or username is already taken.
 * Returns the conflicting field name, or null if both are free.
 */
export const checkUserExists = async (email, username) => {
    const existing = await User.findOne({
        where: { [Op.or]: [{ email }, { username }] },
        attributes: ['email', 'username'],
    });

    if (!existing) return null;
    return existing.email === email ? 'email' : 'username';
};

/**
 * Persist a new user and return the sanitised record.
 */
export const createUser = async ({ username, email, password }) => {
    const user = await User.create({ username, email, password });
    return {
        id: user.id,
        username: user.username,
        email: user.email,
    };
};

// ─── Login ────────────────────────────────────────────────────────────────────

/**
 * Look up a user by email.
 * Returns the full model instance (needed for comparePassword) or null.
 */
export const findUserByEmail = async (email) => {
    return User.findOne({ where: { email } });
};

/**
 * Validate credentials and, on success, flip isOnline + return a token.
 * Throws a structured error so the controller stays thin.
 */
export const authenticateUser = async (email, password) => {
    const user = await findUserByEmail(email);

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

    const token = generateToken(user);
    const refreshToken = generateRefreshToken(user);

    return {
        token, refreshToken,
        user: {
            id: user.id,
            username: user.username,
            email: user.email,
        },
    };
};

export const getUserById = async (userId) => {
    const user = await User.findOne({
        where: { id: userId },
        attributes: ['id', 'username', 'email', 'isOnline', 'createdAt']
    });

    if (!user) {
        const err = new Error('User not found');
        err.status = 404;
        throw err;
    }

    return user;
};

// ─── Logout ───────────────────────────────────────────────────────────────────

/**
 * Flip the user's online flag to false.
 */
export const deactivateUser = async (userId) => {
    await User.update({ isOnline: false }, { where: { id: userId } });
};
export const verifyRefreshToken = (token) => {
    return jwt.verify(token, process.env.JWT_REFRESH_SECRET);
};
// export {
//     checkUserExists,
//     createUser,
//     authenticateUser,
//     deactivateUser,
//     generateToken,
// };