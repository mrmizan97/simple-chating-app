"use client";
import { useState, useEffect, useRef, useCallback } from 'react';
import { io } from 'socket.io-client';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

export default function ChatApp() {
  // ─── Auth ───────────────────────────────────────────────────────────────
  const [authMode, setAuthMode] = useState('login');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [token, setToken] = useState(null);
  const [me, setMe] = useState(null);
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  // ─── Chat ───────────────────────────────────────────────────────────────
  const [tab, setTab] = useState('users'); // 'users' | 'groups'
  const [users, setUsers] = useState([]);
  const [groups, setGroups] = useState([]);
  const [active, setActive] = useState(null); // { kind: 'user'|'group', id, name }
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [onlineIds, setOnlineIds] = useState(new Set());

  const socketRef = useRef(null);
  const messagesEndRef = useRef(null);
  const activeRef = useRef(null);

  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  // ─── Restore session ────────────────────────────────────────────────────
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const saved = localStorage.getItem('chat_auth');
    if (!saved) return;
    try {
      const { token: t, user } = JSON.parse(saved);
      if (t && user) {
        setToken(t);
        setMe(user);
      }
    } catch {}
  }, []);

  // ─── Socket ─────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!token) return;
    const socket = io(API_URL, { auth: { token } });
    socketRef.current = socket;

    socket.on('connect_error', (err) => console.error('socket', err.message));

    socket.on('direct_message', (msg) => {
      const a = activeRef.current;
      if (a?.kind === 'user' && (msg.senderId === a.id || msg.receiverId === a.id)) {
        setMessages((prev) =>
          prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]
        );
      }
    });

    socket.on('group_message', (msg) => {
      const a = activeRef.current;
      if (a?.kind === 'group' && msg.groupId === a.id) {
        setMessages((prev) =>
          prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]
        );
      }
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [token]);

  // ─── Load users + groups when authed ────────────────────────────────────
  useEffect(() => {
    if (!token) return;
    const headers = { Authorization: `Bearer ${token}` };

    fetch(`${API_URL}/api/auth/users`, { headers })
      .then((r) => r.json())
      .then((d) => d.status && setUsers(d.users || []))
      .catch(() => {});

    fetch(`${API_URL}/api/auth/groups`, { headers })
      .then((r) => r.json())
      .then((d) => d.status && setGroups(d.groups || []))
      .catch(() => {});
  }, [token]);

  // ─── Load history on active change ──────────────────────────────────────
  useEffect(() => {
    if (!token || !active) return;
    setMessages([]);
    const headers = { Authorization: `Bearer ${token}` };
    const url =
      active.kind === 'user'
        ? `${API_URL}/api/auth/messages/${active.id}`
        : `${API_URL}/api/auth/groups/${active.id}/messages`;

    fetch(url, { headers })
      .then((r) => r.json())
      .then((d) => {
        if (d.status) setMessages(d.messages || []);
      })
      .catch(() => {});
  }, [active, token]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // ─── Auth actions ───────────────────────────────────────────────────────
  const handleAuthSubmit = async () => {
    setAuthError('');
    if (!email.trim() || !password.trim()) {
      setAuthError('Email and password are required');
      return;
    }
    if (authMode === 'register' && !username.trim()) {
      setAuthError('Username is required');
      return;
    }
    setAuthLoading(true);
    try {
      if (authMode === 'register') {
        const r = await fetch(`${API_URL}/api/auth/register`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: username.trim(), email: email.trim(), password }),
        });
        const d = await r.json();
        if (!d.status) {
          setAuthError(d.message || 'Registration failed');
          return;
        }
        setAuthMode('login');
        setAuthError('Registered! Please log in.');
        return;
      }

      const r = await fetch(`${API_URL}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const d = await r.json();
      if (!d.status) {
        setAuthError(d.message || 'Login failed');
        return;
      }
      localStorage.setItem('chat_auth', JSON.stringify({ token: d.token, user: d.user }));
      setToken(d.token);
      setMe(d.user);
    } catch {
      setAuthError('Network error');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('chat_auth');
    setToken(null);
    setMe(null);
    setActive(null);
    setMessages([]);
    setUsers([]);
    setGroups([]);
  };

  // ─── Send message ───────────────────────────────────────────────────────
  const send = useCallback(async () => {
    if (!draft.trim() || !active || !token) return;
    const body =
      active.kind === 'user'
        ? { content: draft.trim(), receiverId: active.id }
        : { content: draft.trim(), groupId: active.id };

    try {
      const r = await fetch(`${API_URL}/api/auth/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(body),
      });
      const d = await r.json();
      if (d.status && d.message) {
        setMessages((prev) =>
          prev.some((m) => m.id === d.message.id) ? prev : [...prev, d.message]
        );
        setDraft('');
      }
    } catch {}
  }, [draft, active, token]);

  const handleKeyPress = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!token) handleAuthSubmit();
      else send();
    }
  };

  // ─── Render: Auth screen ────────────────────────────────────────────────
  if (!token || !me) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-500 via-purple-500 to-pink-500 flex items-center justify-center p-4">
        <div className="bg-white rounded-3xl shadow-2xl p-8 w-full max-w-md">
          <div className="text-center mb-8">
            <div className="w-20 h-20 bg-gradient-to-br from-blue-500 to-purple-600 rounded-full mx-auto mb-4 flex items-center justify-center">
              <svg className="w-10 h-10 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
              </svg>
            </div>
            <h1 className="text-3xl font-bold text-gray-800 mb-2">
              {authMode === 'login' ? 'Welcome Back' : 'Create Account'}
            </h1>
            <p className="text-gray-600">
              {authMode === 'login' ? 'Sign in to start chatting' : 'Register to join'}
            </p>
          </div>

          <div className="space-y-4">
            {authMode === 'register' && (
              <input
                type="text"
                placeholder="Username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                onKeyDown={handleKeyPress}
                className="w-full px-4 py-3 border-2 border-gray-200 rounded-xl focus:border-blue-500 focus:outline-none text-gray-800"
              />
            )}
            <input
              type="email"
              placeholder="Email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              onKeyDown={handleKeyPress}
              className="w-full px-4 py-3 border-2 border-gray-200 rounded-xl focus:border-blue-500 focus:outline-none text-gray-800"
            />
            <input
              type="password"
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onKeyDown={handleKeyPress}
              className="w-full px-4 py-3 border-2 border-gray-200 rounded-xl focus:border-blue-500 focus:outline-none text-gray-800"
            />
            {authError && <p className="text-sm text-center text-red-500">{authError}</p>}
            <button
              onClick={handleAuthSubmit}
              disabled={authLoading}
              className="w-full bg-gradient-to-r from-blue-500 to-purple-600 text-white py-3 rounded-xl font-semibold hover:shadow-lg transition-all disabled:opacity-50"
            >
              {authLoading ? 'Please wait...' : authMode === 'login' ? 'Login' : 'Register'}
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthError('');
                setAuthMode(authMode === 'login' ? 'register' : 'login');
              }}
              className="w-full text-sm text-blue-600 hover:underline"
            >
              {authMode === 'login'
                ? "Don't have an account? Register"
                : 'Already have an account? Login'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ─── Render: Chat ───────────────────────────────────────────────────────
  const list = tab === 'users' ? users : groups;

  return (
    <div className="h-screen bg-gray-100 flex">
      {/* Sidebar */}
      <aside className="w-80 bg-white border-r border-gray-200 flex flex-col">
        {/* User header */}
        <div className="p-4 border-b border-gray-200 flex items-center justify-between bg-gradient-to-r from-blue-500 to-purple-600 text-white">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 bg-white/20 rounded-full flex items-center justify-center font-semibold">
              {me.username?.[0]?.toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="font-semibold truncate">{me.username}</div>
              <div className="text-xs text-white/80 truncate">{me.email}</div>
            </div>
          </div>
          <button
            onClick={handleLogout}
            className="text-xs px-3 py-1.5 bg-white/20 hover:bg-white/30 rounded-full transition"
          >
            Logout
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-gray-200">
          <button
            onClick={() => {
              setTab('users');
              setActive(null);
            }}
            className={`flex-1 py-3 text-sm font-medium transition ${
              tab === 'users'
                ? 'text-blue-600 border-b-2 border-blue-600 bg-blue-50'
                : 'text-gray-600 hover:bg-gray-50'
            }`}
          >
            Users ({users.length})
          </button>
          <button
            onClick={() => {
              setTab('groups');
              setActive(null);
            }}
            className={`flex-1 py-3 text-sm font-medium transition ${
              tab === 'groups'
                ? 'text-blue-600 border-b-2 border-blue-600 bg-blue-50'
                : 'text-gray-600 hover:bg-gray-50'
            }`}
          >
            Groups ({groups.length})
          </button>
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto">
          {list.length === 0 && (
            <div className="p-6 text-center text-sm text-gray-500">
              No {tab} yet
            </div>
          )}
          {list.map((item) => {
            const id = item.id;
            const name = item.username || item.name;
            const isActive =
              active?.kind === (tab === 'users' ? 'user' : 'group') && active?.id === id;
            const online = tab === 'users' && (onlineIds.has(id) || item.isOnline);

            return (
              <button
                key={`${tab}-${id}`}
                onClick={() =>
                  setActive({
                    kind: tab === 'users' ? 'user' : 'group',
                    id,
                    name,
                  })
                }
                className={`w-full text-left px-4 py-3 flex items-center gap-3 border-b border-gray-100 transition ${
                  isActive ? 'bg-blue-50' : 'hover:bg-gray-50'
                }`}
              >
                <div className="relative flex-shrink-0">
                  <div
                    className={`w-11 h-11 rounded-full flex items-center justify-center text-white font-semibold ${
                      tab === 'users'
                        ? 'bg-gradient-to-br from-purple-400 to-pink-500'
                        : 'bg-gradient-to-br from-green-400 to-teal-500'
                    }`}
                  >
                    {name?.[0]?.toUpperCase() || '?'}
                  </div>
                  {tab === 'users' && (
                    <span
                      className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-white ${
                        online ? 'bg-green-500' : 'bg-gray-400'
                      }`}
                    />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-medium text-gray-800 truncate">{name}</div>
                  <div className="text-xs text-gray-500 truncate">
                    {tab === 'users'
                      ? online
                        ? 'online'
                        : 'offline'
                      : item.description || 'Group chat'}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </aside>

      {/* Chat area */}
      <main className="flex-1 flex flex-col">
        {!active ? (
          <div className="flex-1 flex items-center justify-center text-gray-500">
            <div className="text-center">
              <div className="text-6xl mb-4">💬</div>
              <p className="text-lg font-medium">Select a {tab === 'users' ? 'user' : 'group'} to start chatting</p>
            </div>
          </div>
        ) : (
          <>
            {/* Chat header */}
            <header className="bg-white border-b border-gray-200 px-6 py-4 flex items-center gap-3 shadow-sm">
              <div
                className={`w-11 h-11 rounded-full flex items-center justify-center text-white font-semibold ${
                  active.kind === 'user'
                    ? 'bg-gradient-to-br from-purple-400 to-pink-500'
                    : 'bg-gradient-to-br from-green-400 to-teal-500'
                }`}
              >
                {active.name?.[0]?.toUpperCase()}
              </div>
              <div>
                <h2 className="font-semibold text-gray-800">{active.name}</h2>
                <p className="text-xs text-gray-500">
                  {active.kind === 'user' ? 'Direct message' : 'Group chat'}
                </p>
              </div>
            </header>

            {/* Messages */}
            <div className="flex-1 overflow-y-auto px-6 py-4 space-y-3 bg-gray-50">
              {messages.length === 0 && (
                <div className="text-center text-sm text-gray-400 py-8">
                  No messages yet. Say hi 👋
                </div>
              )}
              {messages.map((msg) => {
                const isOwn = msg.senderId === me.id;
                return (
                  <div
                    key={msg.id}
                    className={`flex ${isOwn ? 'justify-end' : 'justify-start'} items-end gap-2`}
                  >
                    {!isOwn && (
                      <div className="w-8 h-8 bg-gradient-to-br from-purple-400 to-pink-500 rounded-full flex items-center justify-center text-white text-xs font-semibold flex-shrink-0">
                        {msg.sender?.username?.[0]?.toUpperCase() || '?'}
                      </div>
                    )}
                    <div className={`max-w-xs lg:max-w-md ${isOwn ? 'order-first' : ''}`}>
                      {!isOwn && active.kind === 'group' && (
                        <div className="text-xs text-gray-600 mb-1 px-3">
                          {msg.sender?.username}
                        </div>
                      )}
                      <div
                        className={`px-4 py-2 rounded-2xl ${
                          isOwn
                            ? 'bg-gradient-to-r from-blue-500 to-purple-600 text-white rounded-br-sm'
                            : 'bg-white text-gray-800 rounded-bl-sm shadow-sm'
                        }`}
                      >
                        <p className="break-words whitespace-pre-wrap">{msg.content}</p>
                      </div>
                      <div
                        className={`text-[10px] text-gray-500 mt-1 px-3 ${
                          isOwn ? 'text-right' : ''
                        }`}
                      >
                        {msg.createdAt &&
                          new Date(msg.createdAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                      </div>
                    </div>
                  </div>
                );
              })}
              <div ref={messagesEndRef} />
            </div>

            {/* Input */}
            <div className="bg-white border-t border-gray-200 px-6 py-4">
              <div className="flex items-center gap-3">
                <input
                  type="text"
                  placeholder="Type a message..."
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={handleKeyPress}
                  className="flex-1 px-4 py-3 bg-gray-100 rounded-full focus:outline-none focus:ring-2 focus:ring-blue-500 text-gray-800"
                />
                <button
                  onClick={send}
                  disabled={!draft.trim()}
                  className="px-6 py-3 bg-gradient-to-r from-blue-500 to-purple-600 text-white rounded-full font-semibold hover:shadow-lg transition disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Send
                </button>
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
