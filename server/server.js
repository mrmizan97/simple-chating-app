import express from 'express';
import http from 'http';
import cors from 'cors';
import {Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';
dotenv.config(); 

import sequelize from './config/database.js';
import authRoutes from './routes/authRoutes.js';
import groupRoutes from './routes/groupRoutes.js';
import messageRoutes from './routes/messageRoutes.js';
import groupService from './services/groupService.js';

const app = express();
const server = http.createServer(app);
// const io = socketIo(server);//when server/client same app
// Configure CORS for Next.js //when server/client app
const io =new Server(server, {
  cors: {
    origin: "http://localhost:3000", // Next.js app URL
    methods: ["GET", "POST"]
  }
});
// Serve static files
// app.use(express.static('public'));
app.use(express.json());
app.use(cors());
app.set('io', io);

// ─── Socket auth ─────────────────────────────────────────────────────────────
io.use((socket, next) => {
  const token = socket.handshake.auth?.token;
  if (!token) return next(new Error('No token'));
  try {
    socket.user = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch {
    next(new Error('Invalid token'));
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/auth', groupRoutes);
app.use('/api/auth', messageRoutes);


sequelize.sync({ alter: false })
  .then(() => console.log('Database synced'))
  .catch(err => console.error('Database sync error:', err));

const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
  console.log(`Socket.IO server running on http://localhost:${PORT}`);
});

// Store connected users
const users = new Map();

// Handle socket connections
io.on('connection', async (socket) => {
  console.log('New user connected:', socket.id);
  socket.join(`user_${socket.user.id}`);

  // Join all group rooms the user belongs to so they receive group broadcasts
  try {
    const myGroups = await groupService.getUserGroups(socket.user.id);
    for (const g of myGroups) socket.join(`group_${g.id}`);
  } catch (err) {
    console.error('Failed to join group rooms:', err.message);
  }

  // Handle user joining
  socket.on('join', (username) => {
    users.set(socket.id, username);
    console.log(`${username} joined the chat`);
    io.emit('user-joined', { username, userCount: users.size });
  });

  // Handle incoming messages
  socket.on('message', (data) => {
    const username = users.get(socket.id);
    io.emit('message', {
      username,
      message: data.message,
      timestamp: new Date().toLocaleTimeString()
    });
  });

  // Handle user typing
  socket.on('typing', () => {
    const username = users.get(socket.id);
    socket.broadcast.emit('typing', username);
  });

  // Handle disconnection
  socket.on('disconnect', () => {
    const username = users.get(socket.id);
    if (username) {
      users.delete(socket.id);
      io.emit('user-left', { username, userCount: users.size });
      console.log(`${username} left the chat`);
    }
    console.log('User disconnected:', socket.id);
  });
});