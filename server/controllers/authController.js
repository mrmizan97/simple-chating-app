const User = require('../models/User');
const { Op } = require('sequelize');
const jwt = require('jsonwebtoken');
// const { JWT_SECRET } = require('../middlewares/authMiddleware');
import { errorResponse, successResponse,validateResponse } from '../utils/response.js';

// Register
const register = async (req, res) => {
    try {
        const { username, email, password } = req.body;

        // Check if user exists
        const exists = await User.findOne({
            where: {
                [Op.or]: [{ email }, { username }]
            }
        });

        if (exists) {
            const errorMessage = {
                errors: {
                    [exists.email === email ? 'email' : 'username']: 'Already exists'
                }
            };
            return validateResponse(res, errorMessage, 422)
        }
        // Create user
        const user = await User.create({ username, email, password });

        // Generate token
        // const token = jwt.sign(
        //   { id: user.id, username: user.username },
        //   JWT_SECRET,
        //   { expiresIn: '7d' }
        // );

        res.status(201).json({
            status: true,
            message: 'User registered successfully',
            //   token,
            user: {
                id: user.id,
                username: user.username,
                email: user.email
            }
        });

    } catch (error) {
        console.error('Registration error:', error);
        res.status(500).json({
            status: false,
            message: 'Registration failed'
        });
    }
};

// Login
// const login = async (req, res) => {
//     try {
//         const { email, password } = req.body;

//         if (!email || !password) {
//             return res.status(400).json({ error: 'Email and password are required' });
//         }

//         // Find user
//         const user = await User.findOne({ where: { email } });

//         if (!user) {
//             return res.status(401).json({ error: 'Invalid credentials' });
//         }

//         // Check password
//         const isValidPassword = await user.comparePassword(password);

//         if (!isValidPassword) {
//             return res.status(401).json({ error: 'Invalid credentials' });
//         }

//         // Update online status
//         await user.update({ isOnline: true });

//         // Generate token
//         const token = jwt.sign(
//             { id: user.id, username: user.username },
//             JWT_SECRET,
//             { expiresIn: '7d' }
//         );

//         res.json({
//             message: 'Login successful',
//             token,
//             user: {
//                 id: user.id,
//                 username: user.username,
//                 email: user.email
//             }
//         });

//     } catch (error) {
//         console.error('Login error:', error);
//         res.status(500).json({ error: 'Login failed' });
//     }
// };

module.exports = {
    register,
    login
};