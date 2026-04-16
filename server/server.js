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

  // ─── Audio/Video Call Signaling ──────────────────────────────────────────
  socket.on('call_request', ({ to, offer, callerName, callType }) => {
    io.to(`user_${to}`).emit('incoming_call', {
      from: socket.user.id,
      callerName: callerName || socket.user.username,
      offer,
      callType: callType || 'audio',
    });
  });

  socket.on('call_accepted', ({ to, answer }) => {
    io.to(`user_${to}`).emit('call_accepted', {
      from: socket.user.id,
      answer,
    });
  });

  socket.on('call_rejected', ({ to }) => {
    io.to(`user_${to}`).emit('call_rejected', {
      from: socket.user.id,
    });
  });

  socket.on('ice_candidate', ({ to, candidate }) => {
    io.to(`user_${to}`).emit('ice_candidate', {
      from: socket.user.id,
      candidate,
    });
  });

  socket.on('call_end', ({ to }) => {
    io.to(`user_${to}`).emit('call_ended', {
      from: socket.user.id,
    });
  });

  // ─── Group Call Signaling ────────────────────────────────────────────────
  socket.on('group_call_request', ({ groupId, offer, callerName, callType }) => {
    socket.to(`group_${groupId}`).emit('incoming_group_call', {
      from: socket.user.id,
      callerName: callerName || socket.user.username,
      groupId,
      offer,
      callType: callType || 'audio',
    });
  });

  socket.on('group_call_accepted', ({ to, groupId, answer }) => {
    io.to(`user_${to}`).emit('group_call_accepted', {
      from: socket.user.id,
      groupId,
      answer,
    });
  });

  socket.on('group_ice_candidate', ({ to, candidate, groupId }) => {
    io.to(`user_${to}`).emit('group_ice_candidate', {
      from: socket.user.id,
      candidate,
      groupId,
    });
  });

  socket.on('group_call_end', ({ groupId }) => {
    socket.to(`group_${groupId}`).emit('group_call_ended', {
      from: socket.user.id,
      groupId,
    });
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