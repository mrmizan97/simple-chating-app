/**
 * Test Setup — creates an Express app + Socket.IO server for testing
 * Uses the real database (chat_db) — run migrations first: npm run migrate
 */
import express from 'express';
import http from 'http';
import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import cors from 'cors';
import dotenv from 'dotenv';
dotenv.config();

import sequelize from '../config/database.js';
import authRoutes from '../routes/authRoutes.js';
import groupRoutes from '../routes/groupRoutes.js';
import messageRoutes from '../routes/messageRoutes.js';
import oauthRoutes from '../routes/oauthRoutes.js';
import groupService from '../services/groupService.js';

const JWT_SECRET = process.env.JWT_SECRET || 'test-secret';

export function createTestApp() {
  const app = express();
  const server = http.createServer(app);

  const io = new Server(server, {
    cors: { origin: '*', methods: ['GET', 'POST'] },
  });

  io.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    if (!token) return next(new Error('No token'));
    try {
      socket.user = jwt.verify(token, JWT_SECRET);
      next();
    } catch {
      next(new Error('Invalid token'));
    }
  });

  const activeGroupCalls = new Map();

  io.on('connection', async (socket) => {
    socket.join(`user_${socket.user.id}`);

    try {
      const myGroups = await groupService.getUserGroups(socket.user.id);
      for (const g of myGroups) socket.join(`group_${g.id}`);
    } catch {}

    // Scoped typing — mirrors the production handler in server.js so the
    // typing.test.js suite exercises the real routing rules.
    socket.on('typing', (payload = {}) => {
      const body = {
        userId: socket.user.id,
        username: socket.user.username,
        groupId: payload.groupId ?? null,
        receiverId: payload.receiverId ?? null,
      };
      if (payload.groupId) socket.to(`group_${payload.groupId}`).emit('typing', body);
      else if (payload.receiverId) socket.to(`user_${payload.receiverId}`).emit('typing', body);
    });
    socket.on('stop_typing', (payload = {}) => {
      const body = {
        userId: socket.user.id,
        groupId: payload.groupId ?? null,
        receiverId: payload.receiverId ?? null,
      };
      if (payload.groupId) socket.to(`group_${payload.groupId}`).emit('stop_typing', body);
      else if (payload.receiverId) socket.to(`user_${payload.receiverId}`).emit('stop_typing', body);
    });

    // Call signaling
    socket.on('call_request', ({ to, offer, callerName, callType }) => {
      io.to(`user_${to}`).emit('incoming_call', {
        from: socket.user.id,
        callerName: callerName || socket.user.username,
        offer,
        callType: callType || 'audio',
      });
    });

    socket.on('call_accepted', ({ to, answer }) => {
      io.to(`user_${to}`).emit('call_accepted', { from: socket.user.id, answer });
    });

    socket.on('call_rejected', ({ to }) => {
      io.to(`user_${to}`).emit('call_rejected', { from: socket.user.id });
    });

    socket.on('call_end', ({ to }) => {
      io.to(`user_${to}`).emit('call_ended', { from: socket.user.id });
    });

    // Group call signaling
    socket.on('group_call_start', async ({ groupId }) => {
      let groupName = '';
      try {
        const group = await groupService.getGroupById(groupId);
        groupName = group.name;
      } catch {}

      if (!activeGroupCalls.has(groupId)) {
        activeGroupCalls.set(groupId, {
          groupName,
          startedBy: socket.user.id,
          startTime: Date.now(),
          participants: new Map(),
        });
      }
      const call = activeGroupCalls.get(groupId);
      call.participants.set(socket.user.id, { username: socket.user.username, status: 'connected' });

      socket.to(`group_${groupId}`).emit('group_call_ring', {
        groupId, groupName,
        callerId: socket.user.id,
        callerName: socket.user.username,
        participants: Object.fromEntries(call.participants),
      });

      socket.emit('group_call_state', {
        groupId, groupName,
        participants: Object.fromEntries(call.participants),
        startTime: call.startTime,
      });
    });

    socket.on('group_call_join', ({ groupId }) => {
      const call = activeGroupCalls.get(groupId);
      if (!call) return;
      call.participants.set(socket.user.id, { username: socket.user.username, status: 'connected' });
      io.to(`group_${groupId}`).emit('group_call_state', {
        groupId,
        groupName: call.groupName,
        participants: Object.fromEntries(call.participants),
        startTime: call.startTime,
      });
      socket.to(`group_${groupId}`).emit('group_call_peer_joined', {
        from: socket.user.id,
        username: socket.user.username,
        groupId,
      });
    });

    socket.on('group_call_leave', ({ groupId }) => {
      const call = activeGroupCalls.get(groupId);
      if (!call) return;
      call.participants.delete(socket.user.id);
      socket.to(`group_${groupId}`).emit('group_call_peer_left', { from: socket.user.id, groupId });
      if (call.participants.size === 0) {
        activeGroupCalls.delete(groupId);
        io.to(`group_${groupId}`).emit('group_call_ended', { groupId });
      }
    });

    socket.on('group_call_check', ({ groupId }, ack) => {
      const call = activeGroupCalls.get(groupId);
      if (call && call.participants.size > 0) {
        ack({ active: true, groupName: call.groupName, participants: Object.fromEntries(call.participants) });
      } else {
        ack({ active: false });
      }
    });

    socket.on('disconnect', () => {
      for (const [groupId, call] of activeGroupCalls.entries()) {
        if (call.participants.has(socket.user.id)) {
          call.participants.delete(socket.user.id);
          if (call.participants.size === 0) activeGroupCalls.delete(groupId);
        }
      }
    });
  });

  app.use(express.json());
  app.use(cors());
  app.set('io', io);

  // OAuth must be mounted before messageRoutes — see server.js for the
  // explanation. Mirroring that order here so the test app matches prod.
  app.use('/api/auth/oauth', oauthRoutes);
  app.use('/api/auth', authRoutes);
  app.use('/api/auth', groupRoutes);
  app.use('/api/auth', messageRoutes);

  return { app, server, io, sequelize };
}

export { sequelize };
