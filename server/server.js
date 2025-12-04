const express = require('express');
const http = require('http');
const socketIo = require('socket.io');

const app = express();
const server = http.createServer(app);
// const io = socketIo(server);//when server/client same app
// Configure CORS for Next.js //when server/client app
const io = socketIo(server, {
  cors: {
    origin: "http://localhost:3000", // Next.js app URL
    methods: ["GET", "POST"]
  }
});
// Serve static files
// app.use(express.static('public'));

// Store connected users
const users = new Map();

// Handle socket connections
io.on('connection', (socket) => {
  console.log('New user connected:', socket.id);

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

const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
  console.log(`Socket.IO server running on http://localhost:${PORT}`);
});
