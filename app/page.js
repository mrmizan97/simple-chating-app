'use client';

import { useState, useEffect, useRef } from 'react';
import io from 'socket.io-client';

export default function ChatApp() {
  const [socket, setSocket] = useState(null);
  const [isConnected, setIsConnected] = useState(false);
  const [username, setUsername] = useState('');
  const [hasJoined, setHasJoined] = useState(false);
  const [message, setMessage] = useState('');
  const [messages, setMessages] = useState([]);
  const [userCount, setUserCount] = useState(0);
  const [typingUser, setTypingUser] = useState(null);
  
  const messagesEndRef = useRef(null);
  const typingTimeoutRef = useRef(null);

  useEffect(() => {
    const socketInstance = io('http://localhost:3001');
    socketInstance.on('connect', () => setIsConnected(true));
    socketInstance.on('disconnect', () => setIsConnected(false));
    setSocket(socketInstance);
    return () => socketInstance.disconnect();
  }, []);

  useEffect(() => {
    if (!socket) return;

    socket.on('user-joined', (data) => {
      setUserCount(data.userCount);
      setMessages((prev) => [...prev, {
        type: 'system',
        message: `${data.username} joined the chat`,
        timestamp: new Date().toLocaleTimeString(),
      }]);
    });

    socket.on('message', (data) => {
      setMessages((prev) => [...prev, { type: 'message', ...data }]);
    });

    socket.on('typing', (username) => {
      setTypingUser(username);
      clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = setTimeout(() => setTypingUser(null), 2000);
    });

    socket.on('user-left', (data) => {
      setUserCount(data.userCount);
      setMessages((prev) => [...prev, {
        type: 'system',
        message: `${data.username} left the chat`,
        timestamp: new Date().toLocaleTimeString(),
      }]);
    });

    return () => {
      socket.off('user-joined');
      socket.off('message');
      socket.off('typing');
      socket.off('user-left');
    };
  }, [socket]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleJoin = (e) => {
    e.preventDefault();
    if (username.trim() && socket && isConnected) {
      socket.emit('join', username.trim());
      setHasJoined(true);
    }
  };

  const handleSendMessage = (e) => {
    e.preventDefault();
    if (message.trim() && socket) {
      socket.emit('message', { message: message.trim() });
      setMessage('');
    }
  };

  const handleTyping = (e) => {
    setMessage(e.target.value);
    if (socket) socket.emit('typing');
  };

  if (!isConnected) {
    return (
      <div className="loading-container">
        <div className="spinner"></div>
      </div>
    );
  }

  if (!hasJoined) {
    return (
      <div className="join-container">
        <div className="join-box">
          <h1 className="join-title">Join Chat</h1>
          <form onSubmit={handleJoin}>
            <input
              type="text"
              placeholder="Enter your username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="form-input"
              autoFocus
            />
            <button
              type="submit"
              disabled={!username.trim()}
              className="join-button"
            >
              Join
            </button>
          </form>
          <div className="online-status">
            {userCount} people online
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="chat-container">
      <header className="chat-header">
        <div>Chat Room</div>
        <div>{userCount} online</div>
      </header>

      <div className="messages-container">
        {messages.length === 0 && (
          <div className="system-message">No messages yet</div>
        )}

        {messages.map((msg, index) => (
          <div key={index} className="message-item">
            {msg.type === 'system' ? (
              <div className="system-message">{msg.message}</div>
            ) : (
              <div>
                <div>
                  <span className="message-username">{msg.username}</span>
                  <span className="message-time">{msg.timestamp}</span>
                </div>
                <div className="message-text">{msg.message}</div>
              </div>
            )}
          </div>
        ))}
        <div ref={messagesEndRef} />
      </div>

      {typingUser && (
        <div className="typing-indicator">
          {typingUser} is typing...
        </div>
      )}

      <div className="input-container">
        <form onSubmit={handleSendMessage}>
          <div className="input-wrapper">
            <input
              type="text"
              placeholder="Type a message..."
              value={message}
              onChange={handleTyping}
              className="message-input"
            />
            <button
              type="submit"
              disabled={!message.trim()}
              className="send-button"
            >
              ➤
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}