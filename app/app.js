'use client';

import { useState, useEffect, useRef } from 'react';
import io from 'socket.io-client';

export default function ChatPage() {
  const [socket, setSocket] = useState(null);
  const [username, setUsername] = useState('');
  const [joined, setJoined] = useState(false);
  const [message, setMessage] = useState('');
  const [messages, setMessages] = useState([]);
  const [userCount, setUserCount] = useState(0);
  const messagesEndRef = useRef(null);

  // Connect to socket server
  useEffect(() => {
    const socketUrl = process.env.NEXT_PUBLIC_SOCKET_URL;
    const newSocket = io(socketUrl, {
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      reconnectionAttempts: 5,
    });
    
    newSocket.on('connect_error', (error) => {
      console.error('Socket connection error:', error);
    });
    
    newSocket.on('error', (error) => {
      console.error('Socket error:', error);
    });
    
    setSocket(newSocket);

    return () => newSocket.close();
  }, []);

  // Listen to socket events
  useEffect(() => {
    if (!socket) return;

    socket.on('user-joined', (data) => {
      setUserCount(data.userCount);
      setMessages(prev => [...prev, { type: 'system', text: `${data.username} joined` }]);
    });

    socket.on('message', (data) => {
      setMessages(prev => [...prev, { type: 'message', ...data }]);
    });

    socket.on('user-left', (data) => {
      setUserCount(data.userCount);
      setMessages(prev => [...prev, { type: 'system', text: `${data.username} left` }]);
    });

    return () => {
      socket.off('user-joined');
      socket.off('message');
      socket.off('user-left');
    };
  }, [socket]);

  // Auto scroll to bottom
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Join chat
  const handleJoin = (e) => {
    e.preventDefault();
    if (username.trim() && socket) {
      socket.emit('join', username);
      setJoined(true);
    }
  };

  // Send message
  const handleSend = (e) => {
    e.preventDefault();
    if (message.trim() && socket) {
      socket.emit('message', { message });
      setMessage('');
    }
  };

  // Join screen
  if (!joined) {
    return (
      <div style={styles.container}>
        <div style={styles.joinBox}>
          <h1 style={styles.title}>Join Chat</h1>
          <form onSubmit={handleJoin}>
            <input
              type="text"
              placeholder="Enter username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              style={styles.input}
            />
            <button type="submit" style={styles.button}>
              Join
            </button>
          </form>
        </div>
      </div>
    );
  }

  // Chat screen
  return (
    <div style={styles.chatContainer}>
      {/* Header */}
      <div style={styles.header}>
        <h2>Chat Room</h2>
        <span>{userCount} online | {username}</span>
      </div>

      {/* Messages */}
      <div style={styles.messages}>
        {messages.map((msg, i) => (
          <div
            key={i}
            style={{
              ...styles.messageItem,
              ...(msg.type === 'system' ? styles.systemMessage : {}),
              ...(msg.username === username ? styles.myMessage : styles.otherMessage)
            }}
          >
            {msg.type === 'system' ? (
              <span>{msg.text}</span>
            ) : (
              <div>
                <strong>{msg.username}:</strong> {msg.message}
                <small style={styles.time}>{msg.timestamp}</small>
              </div>
            )}
          </div>
        ))}
        <div ref={messagesEndRef} />
      </div>

      {/* Input */}
      <form onSubmit={handleSend} style={styles.inputForm}>
        <input
          type="text"
          placeholder="Type message..."
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          style={styles.messageInput}
        />
        <button type="submit" style={styles.sendButton}>
          Send
        </button>
      </form>
    </div>
  );
}

const styles = {
  container: {
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'center',
    minHeight: '100vh',
    backgroundColor: '#f0f0f0',
  },
  joinBox: {
    backgroundColor: 'white',
    padding: '40px',
    borderRadius: '10px',
    boxShadow: '0 2px 10px rgba(0,0,0,0.1)',
    width: '400px',
  },
  title: {
    textAlign: 'center',
    marginBottom: '20px',
  },
  input: {
    width: '100%',
    padding: '12px',
    marginBottom: '15px',
    border: '1px solid #ddd',
    borderRadius: '5px',
    fontSize: '16px',
  },
  button: {
    width: '100%',
    padding: '12px',
    backgroundColor: '#0070f3',
    color: 'white',
    border: 'none',
    borderRadius: '5px',
    fontSize: '16px',
    cursor: 'pointer',
  },
  chatContainer: {
    display: 'flex',
    flexDirection: 'column',
    height: '100vh',
  },
  header: {
    backgroundColor: '#0070f3',
    color: 'white',
    padding: '15px 20px',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  messages: {
    flex: 1,
    overflowY: 'auto',
    padding: '20px',
    backgroundColor: '#f9f9f9',
  },
  messageItem: {
    marginBottom: '10px',
    padding: '10px',
    borderRadius: '8px',
  },
  systemMessage: {
    textAlign: 'center',
    color: '#888',
    fontStyle: 'italic',
    fontSize: '14px',
  },
  myMessage: {
    backgroundColor: '#0070f3',
    color: 'white',
    marginLeft: 'auto',
    maxWidth: '70%',
  },
  otherMessage: {
    backgroundColor: 'white',
    maxWidth: '70%',
  },
  time: {
    display: 'block',
    fontSize: '11px',
    marginTop: '5px',
    opacity: 0.7,
  },
  inputForm: {
    display: 'flex',
    padding: '15px',
    backgroundColor: 'white',
    borderTop: '1px solid #ddd',
  },
  messageInput: {
    flex: 1,
    padding: '12px',
    border: '1px solid #ddd',
    borderRadius: '5px',
    fontSize: '16px',
    marginRight: '10px',
  },
  sendButton: {
    padding: '12px 24px',
    backgroundColor: '#0070f3',
    color: 'white',
    border: 'none',
    borderRadius: '5px',
    cursor: 'pointer',
  },
};