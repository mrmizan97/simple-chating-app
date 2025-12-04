let socket;
let username = '';
let typingTimeout;

// Join chat
function joinChat() {
  const input = document.getElementById('username-input');
  username = input.value.trim();
  
  if (!username) {
    alert('Please enter a username');
    return;
  }

  // Connect to socket
  socket = io();
  
  // Emit join event
  socket.emit('join', username);
  
  // Show chat screen
  document.getElementById('login-screen').style.display = 'none';
  document.getElementById('chat-screen').style.display = 'flex';
  document.getElementById('message-input').focus();
  
  setupSocketListeners();
}

// Setup socket event listeners
function setupSocketListeners() {
  // Listen for messages
  socket.on('message', (data) => {
    displayMessage(data);
  });
  
  // Listen for user joined
  socket.on('user-joined', (data) => {
    updateUserCount(data.userCount);
    displaySystemMessage(`${data.username} joined the chat`);
  });
  
  // Listen for user left
  socket.on('user-left', (data) => {
    updateUserCount(data.userCount);
    displaySystemMessage(`${data.username} left the chat`);
  });
  
  // Listen for typing
  socket.on('typing', (username) => {
    showTypingIndicator(username);
  });
}

// Send message
function sendMessage() {
  const input = document.getElementById('message-input');
  const message = input.value.trim();
  
  if (!message) return;
  
  socket.emit('message', { message });
  input.value = '';
  input.focus();
}

// Display message
function displayMessage(data) {
  const messagesDiv = document.getElementById('messages');
  const messageDiv = document.createElement('div');
  messageDiv.className = 'message';
  
  messageDiv.innerHTML = `
    <div class="message-header">
      <span class="username">${escapeHtml(data.username)}</span>
      <span class="timestamp">${data.timestamp}</span>
    </div>
    <div class="message-text">${escapeHtml(data.message)}</div>
  `;
  
  messagesDiv.appendChild(messageDiv);
  messagesDiv.scrollTop = messagesDiv.scrollHeight;
}

// Display system message
function displaySystemMessage(text) {
  const messagesDiv = document.getElementById('messages');
  const messageDiv = document.createElement('div');
  messageDiv.className = 'system-message';
  messageDiv.textContent = text;
  
  messagesDiv.appendChild(messageDiv);
  messagesDiv.scrollTop = messagesDiv.scrollHeight;
}

// Update user count
function updateUserCount(count) {
  document.getElementById('user-count').textContent = `${count} user${count !== 1 ? 's' : ''} online`;
}

// Show typing indicator
function showTypingIndicator(typingUsername) {
  const indicator = document.getElementById('typing-indicator');
  indicator.textContent = `${typingUsername} is typing...`;
  
  clearTimeout(typingTimeout);
  typingTimeout = setTimeout(() => {
    indicator.textContent = '';
  }, 3000);
}

// Handle typing
document.addEventListener('DOMContentLoaded', () => {
  const messageInput = document.getElementById('message-input');
  const usernameInput = document.getElementById('username-input');
  
  let lastTypingTime = 0;
  
  messageInput?.addEventListener('input', () => {
    if (!socket) return;
    
    const now = Date.now();
    if (now - lastTypingTime > 2000) {
      socket.emit('typing');
      lastTypingTime = now;
    }
  });
  
  // Send message on Enter key
  messageInput?.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
      sendMessage();
    }
  });
  
  // Join on Enter key
  usernameInput?.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
      joinChat();
    }
  });
});

// Escape HTML to prevent XSS
function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}