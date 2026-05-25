"use client";
import { useState, useEffect, useRef, useCallback } from 'react';
import { io } from 'socket.io-client';
import {
  unlock as unlockSound,
  playMessage,
  startOutgoingRing,
  startIncomingRing,
  stopRing,
  playConnect,
  playHangup,
} from './sounds';
import VoiceRecorder from './components/VoiceRecorder';
import AudioMessage from './components/AudioMessage';
import OAuthButtons from './components/OAuthButtons';

const API_URL = process.env.NEXT_PUBLIC_API_URL || (typeof window !== 'undefined'
  ? window.location.protocol === 'https:' && window.location.port === '3443'
    ? `https://${window.location.hostname}:3444`  // local HTTPS dev proxy
    : window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
    ? `http://${window.location.hostname}:3001`    // local dev
    : `${window.location.origin}`                  // production (nginx proxies /api)
  : 'http://localhost:3001');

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
  const [hydrated, setHydrated] = useState(false);

  // ─── Chat ───────────────────────────────────────────────────────────────
  const [tab, setTab] = useState('users'); // 'users' | 'groups'
  const [users, setUsers] = useState([]);
  const [groups, setGroups] = useState([]);
  const [active, setActive] = useState(null); // { kind: 'user'|'group', id, name }
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [onlineIds, setOnlineIds] = useState(new Set());

  // ─── Notifications ──────────────────────────────────────────────────────
  const [unreadUsers, setUnreadUsers] = useState({}); // { [userId]: count }
  const [unreadGroups, setUnreadGroups] = useState({}); // { [groupId]: count }
  // Typing presence per scope.
  // Shape: { user:<id>: { username, until }, group:<id>:<userId>: { username, until } }
  // `until` is a timestamp so a stuck client doesn't leave a permanent indicator.
  const [typingUsers, setTypingUsers] = useState({});
  const [toast, setToast] = useState(null); // { title, body, kind, id }

  // ─── Group panels ──────────────────────────────────────────────────────
  const [groupDetails, setGroupDetails] = useState(null); // { id, name, members: [...] }
  const [showMembers, setShowMembers] = useState(false);
  const [showAddMember, setShowAddMember] = useState(false);
  const [addMemberSelection, setAddMemberSelection] = useState([]);
  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupDesc, setNewGroupDesc] = useState('');
  const [newGroupMembers, setNewGroupMembers] = useState([]);
  const [sending, setSending] = useState(false);
  const [addingMembers, setAddingMembers] = useState(false);
  const [creatingGroup, setCreatingGroup] = useState(false);

  // ─── Call state (1-to-1) ─────────────────────────────────────────────────
  const [callState, setCallState] = useState('idle'); // idle | outgoing | incoming | active
  const [callPeer, setCallPeer] = useState(null); // { id, name }
  const [callType, setCallType] = useState('audio');
  const [isMuted, setIsMuted] = useState(false);
  const [callDuration, setCallDuration] = useState(0);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [peerScreenSharing, setPeerScreenSharing] = useState(false);

  // ─── Group call state (WhatsApp-style) ──────────────────────────────────
  const [groupCallState, setGroupCallState] = useState('idle'); // idle | ringing | active
  const [groupCallInfo, setGroupCallInfo] = useState(null); // { groupId, groupName, callerName, callerId }
  const [groupCallParticipants, setGroupCallParticipants] = useState({}); // { [userId]: { username, status } }
  const [activeGroupCallId, setActiveGroupCallId] = useState(null); // shown as "Join" button in group header

  // ─── Call popup controls ──────────────────────────────────────────────
  const [callPopupMode, setCallPopupMode] = useState('normal'); // 'mini' | 'normal' | 'max'
  const [callPopupPos, setCallPopupPos] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragOffset = useRef({ x: 0, y: 0 });
  const popupRef = useRef(null);

  // Reset popup mode when call starts
  useEffect(() => {
    if (callState !== 'idle' || groupCallState !== 'idle') {
      setCallPopupMode('normal');
      setCallPopupPos({ x: 0, y: 0 });
    }
  }, [callState, groupCallState]);

  const onDragStart = (e) => {
    if (callPopupMode === 'max') return;
    const el = popupRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    dragOffset.current = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    setIsDragging(true);
  };

  useEffect(() => {
    if (!isDragging) return;
    const onMove = (e) => {
      setCallPopupPos({
        x: e.clientX - dragOffset.current.x,
        y: e.clientY - dragOffset.current.y,
      });
    };
    const onUp = () => setIsDragging(false);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [isDragging]);

  const socketRef = useRef(null);
  const messagesEndRef = useRef(null);
  const activeRef = useRef(null);
  const meRef = useRef(null);
  const peerConnectionRef = useRef(null);
  const localStreamRef = useRef(null);
  const remoteAudioRef = useRef(null);
  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const callTimerRef = useRef(null);
  const iceCandidateQueue = useRef([]);

  // Group call refs (mesh: one PeerConnection per participant)
  const groupPCsRef = useRef({}); // { [peerId]: RTCPeerConnection }
  const groupStreamRef = useRef(null);
  const cameraVideoTrackRef = useRef(null); // saved camera track while a screen track is sent in its place
  const screenStreamRef = useRef(null); // raw display-media stream (for stopping its tracks)
  const groupAudiosRef = useRef({}); // { [peerId]: HTMLAudioElement }
  const groupIceQueues = useRef({}); // { [peerId]: [candidate] }

  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  useEffect(() => {
    meRef.current = me;
  }, [me]);

  const showToast = useCallback((payload) => {
    setToast({ ...payload, key: Date.now() });
  }, []);

  const totalUnread =
    Object.values(unreadUsers).reduce((a, b) => a + b, 0) +
    Object.values(unreadGroups).reduce((a, b) => a + b, 0);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.title = totalUnread > 0 ? `(${totalUnread}) Chat` : 'Chat';
  }, [totalUnread]);

  // ─── WebRTC helpers ─────────────────────────────────────────────────────
  // ─── Bind video streams to elements when they mount ────────────────────
  const [remoteStream, setRemoteStream] = useState(null);

  useEffect(() => {
    if (localVideoRef.current && localStreamRef.current && callType === 'video') {
      localVideoRef.current.srcObject = localStreamRef.current;
    }
  }, [callState, callPopupMode, callType]);

  useEffect(() => {
    if (remoteVideoRef.current && remoteStream && callType === 'video') {
      remoteVideoRef.current.srcObject = remoteStream;
    }
  }, [callState, callPopupMode, callType, remoteStream]);

  const ICE_SERVERS = {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
    ],
  };

  const cleanupCall = useCallback(() => {
    if (peerConnectionRef.current) {
      peerConnectionRef.current.close();
      peerConnectionRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    if (callTimerRef.current) {
      clearInterval(callTimerRef.current);
      callTimerRef.current = null;
    }
    iceCandidateQueue.current = [];
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }
    cameraVideoTrackRef.current = null;
    setCallState('idle');
    setCallPeer(null);
    setIsMuted(false);
    setCallDuration(0);
    setRemoteStream(null);
    setIsScreenSharing(false);
    setPeerScreenSharing(false);
  }, []);

  const startCallTimer = useCallback(() => {
    setCallDuration(0);
    callTimerRef.current = setInterval(() => {
      setCallDuration((d) => d + 1);
    }, 1000);
  }, []);

  const formatDuration = (s) => {
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  };

  const createPeerConnection = useCallback(
    (peerId) => {
      const pc = new RTCPeerConnection(ICE_SERVERS);

      pc.onicecandidate = (e) => {
        if (e.candidate && socketRef.current) {
          socketRef.current.emit('ice_candidate', {
            to: peerId,
            candidate: e.candidate,
          });
        }
      };

      pc.ontrack = (e) => {
        const stream = e.streams[0];
        setRemoteStream(stream);
        if (remoteVideoRef.current) remoteVideoRef.current.srcObject = stream;
        if (remoteAudioRef.current) remoteAudioRef.current.srcObject = stream;
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
          cleanupCall();
        }
      };

      peerConnectionRef.current = pc;
      return pc;
    },
    [cleanupCall]
  );

  // ─── Start outgoing call ────────────────────────────────────────────────
  const startCall = useCallback(
    async (peerId, peerName, type = 'audio') => {
      if (callState !== 'idle' || !socketRef.current) return;
      if (!navigator.mediaDevices?.getUserMedia) {
        showToast({ kind: 'user', id: 0, title: 'Not supported', body: 'Camera/mic not available. Use HTTPS or Brave browser.' });
        return;
      }
      try {
        const isVideo = type === 'video';
        let stream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: true,
            video: isVideo ? { facingMode: 'user' } : false,
          });
        } catch (mediaErr) {
          console.warn('getUserMedia failed:', mediaErr.name, mediaErr.message);
          if (isVideo && mediaErr.name !== 'NotAllowedError') {
            type = 'audio';
            stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
          } else {
            throw mediaErr;
          }
        }
        localStreamRef.current = stream;

        const pc = createPeerConnection(peerId);
        stream.getTracks().forEach((t) => pc.addTrack(t, stream));

        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);

        setCallState('outgoing');
        setCallPeer({ id: peerId, name: peerName });
        setCallType(type);

        socketRef.current.emit('call_request', {
          to: peerId,
          offer,
          callerName: meRef.current?.username,
          callType: type,
        });
        startOutgoingRing();
      } catch (err) {
        console.error('Failed to start call:', err);
        showToast({ kind: 'user', id: 0, title: 'Call failed', body: err.message || 'Could not start call' });
        cleanupCall();
      }
    },
    [callState, createPeerConnection, cleanupCall, showToast]
  );

  // ─── Accept incoming call ───────────────────────────────────────────────
  const acceptCall = useCallback(
    async (peerId, offer) => {
      if (!socketRef.current) return;
      try {
        const isVideo = callType === 'video';
        let stream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: isVideo });
        } catch (mediaErr) {
          if (isVideo) {
            stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
          } else {
            throw mediaErr;
          }
        }
        localStreamRef.current = stream;

        const pc = createPeerConnection(peerId);
        stream.getTracks().forEach((t) => pc.addTrack(t, stream));

        await pc.setRemoteDescription(new RTCSessionDescription(offer));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);

        // Flush queued ICE candidates
        for (const c of iceCandidateQueue.current) {
          await pc.addIceCandidate(new RTCIceCandidate(c));
        }
        iceCandidateQueue.current = [];

        stopRing();
        playConnect();
        setCallState('active');
        startCallTimer();

        socketRef.current.emit('call_accepted', { to: peerId, answer });
      } catch (err) {
        console.error('Failed to accept call:', err);
        cleanupCall();
      }
    },
    [createPeerConnection, cleanupCall, startCallTimer]
  );

  const rejectCall = useCallback(
    (peerId) => {
      if (socketRef.current) {
        socketRef.current.emit('call_rejected', { to: peerId });
      }
      stopRing();
      playHangup();
      cleanupCall();
    },
    [cleanupCall]
  );

  const endCall = useCallback(() => {
    if (callPeer && socketRef.current) {
      socketRef.current.emit('call_end', { to: callPeer.id });
    }
    stopRing();
    playHangup();
    cleanupCall();
  }, [callPeer, cleanupCall]);

  const toggleMute = useCallback(() => {
    const stream = localStreamRef.current || groupStreamRef.current;
    if (stream) {
      const track = stream.getAudioTracks()[0];
      if (track) {
        track.enabled = !track.enabled;
        setIsMuted(!track.enabled);
      }
    }
  }, []);

  // ─── Screen sharing (1-to-1, swaps the video track via replaceTrack) ───
  const stopScreenShare = useCallback(async () => {
    const pc = peerConnectionRef.current;
    if (!pc) return;
    const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
    const cameraTrack = cameraVideoTrackRef.current;
    if (sender && cameraTrack && cameraTrack.readyState === 'live') {
      try { await sender.replaceTrack(cameraTrack); } catch {}
    }
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }
    // Re-bind local preview to the camera track via the original local stream
    if (localStreamRef.current && localVideoRef.current) {
      localVideoRef.current.srcObject = localStreamRef.current;
    }
    cameraVideoTrackRef.current = null;
    setIsScreenSharing(false);
    if (callPeer && socketRef.current) {
      socketRef.current.emit('screen_share_stopped', { to: callPeer.id });
    }
  }, [callPeer]);

  const startScreenShare = useCallback(async () => {
    const pc = peerConnectionRef.current;
    if (!pc) return;
    if (!navigator.mediaDevices?.getDisplayMedia) {
      showToast({ kind: 'user', id: 0, title: 'Not supported', body: 'Screen capture needs HTTPS or a Chromium-based browser.' });
      return;
    }
    try {
      const screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      const screenTrack = screenStream.getVideoTracks()[0];
      if (!screenTrack) throw new Error('No screen track');
      const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
      if (!sender) {
        screenStream.getTracks().forEach((t) => t.stop());
        showToast({ kind: 'user', id: 0, title: 'Screen share unavailable', body: 'Screen sharing requires a video call.' });
        return;
      }
      // Remember the camera track so we can swap back on stop
      cameraVideoTrackRef.current = sender.track;
      screenStreamRef.current = screenStream;
      await sender.replaceTrack(screenTrack);
      // Show our own screen capture in the local preview
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = screenStream;
      }
      // User can also press the browser's built-in "Stop sharing" — handle it
      screenTrack.addEventListener('ended', () => { stopScreenShare(); });
      setIsScreenSharing(true);
      if (callPeer && socketRef.current) {
        socketRef.current.emit('screen_share_started', { to: callPeer.id });
      }
    } catch (err) {
      if (err && err.name !== 'NotAllowedError') {
        console.error('startScreenShare failed:', err);
        showToast({ kind: 'user', id: 0, title: 'Screen share failed', body: err.message || 'Could not start screen share' });
      }
    }
  }, [callPeer, showToast, stopScreenShare]);

  const toggleScreenShare = useCallback(() => {
    if (isScreenSharing) stopScreenShare();
    else startScreenShare();
  }, [isScreenSharing, startScreenShare, stopScreenShare]);

  // ─── Group Call helpers (WhatsApp-style mesh) ──────────────────────────
  const groupCallInfoRef = useRef(null);
  useEffect(() => {
    groupCallInfoRef.current = groupCallInfo;
  }, [groupCallInfo]);

  const cleanupGroupCall = useCallback(() => {
    Object.values(groupPCsRef.current).forEach((pc) => pc.close());
    groupPCsRef.current = {};
    Object.values(groupAudiosRef.current).forEach((el) => {
      el.srcObject = null;
      el.remove();
    });
    groupAudiosRef.current = {};
    groupIceQueues.current = {};
    if (groupStreamRef.current) {
      groupStreamRef.current.getTracks().forEach((t) => t.stop());
      groupStreamRef.current = null;
    }
    if (callTimerRef.current) {
      clearInterval(callTimerRef.current);
      callTimerRef.current = null;
    }
    setGroupCallState('idle');
    setGroupCallInfo(null);
    setGroupCallParticipants({});
    setIsMuted(false);
    setCallDuration(0);
  }, []);

  const createGroupPC = useCallback((peerId) => {
    if (groupPCsRef.current[peerId]) return groupPCsRef.current[peerId];
    const pc = new RTCPeerConnection(ICE_SERVERS);

    pc.onicecandidate = (e) => {
      if (e.candidate && socketRef.current) {
        socketRef.current.emit('group_ice_candidate', {
          to: peerId,
          candidate: e.candidate,
          groupId: groupCallInfoRef.current?.groupId,
        });
      }
    };

    pc.ontrack = (e) => {
      const stream = e.streams[0];
      const hasVideo = stream.getVideoTracks().length > 0;
      if (!groupAudiosRef.current[peerId]) {
        const el = document.createElement(hasVideo ? 'video' : 'audio');
        el.autoplay = true;
        if (hasVideo) el.playsInline = true;
        el.style.display = 'none';
        document.body.appendChild(el);
        groupAudiosRef.current[peerId] = el;
      }
      groupAudiosRef.current[peerId].srcObject = stream;
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
        pc.close();
        delete groupPCsRef.current[peerId];
        if (groupAudiosRef.current[peerId]) {
          groupAudiosRef.current[peerId].srcObject = null;
          groupAudiosRef.current[peerId].remove();
          delete groupAudiosRef.current[peerId];
        }
      }
    };

    if (groupStreamRef.current) {
      groupStreamRef.current.getTracks().forEach((t) => pc.addTrack(t, groupStreamRef.current));
    }

    groupPCsRef.current[peerId] = pc;
    return pc;
  }, []);

  // Start or join a group call
  const startGroupCall = useCallback(
    async (groupId, groupName) => {
      if (groupCallState !== 'idle' || callState !== 'idle' || !socketRef.current) return;
      try {
        let stream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: callType === 'video' });
        } catch (mediaErr) {
          if (callType === 'video') {
            stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
          } else {
            throw mediaErr;
          }
        }
        groupStreamRef.current = stream;

        setGroupCallState('active');
        setGroupCallInfo({ groupId, groupName });
        setCallDuration(0);
        callTimerRef.current = setInterval(() => setCallDuration((d) => d + 1), 1000);

        socketRef.current.emit('group_call_start', { groupId });
        startOutgoingRing();
      } catch (err) {
        console.error('Failed to start group call:', err);
        cleanupGroupCall();
      }
    },
    [groupCallState, callState, cleanupGroupCall]
  );

  // Accept ringing call
  const acceptGroupCall = useCallback(async () => {
    if (!socketRef.current || !groupCallInfo) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      groupStreamRef.current = stream;

      stopRing();
      playConnect();
      setGroupCallState('active');
      setCallDuration(0);
      callTimerRef.current = setInterval(() => setCallDuration((d) => d + 1), 1000);

      socketRef.current.emit('group_call_join', { groupId: groupCallInfo.groupId });
    } catch (err) {
      console.error('Failed to accept group call:', err);
      cleanupGroupCall();
    }
  }, [groupCallInfo, cleanupGroupCall]);

  // Join ongoing call (from "Join" button in chat header)
  const joinGroupCall = useCallback(
    async (groupId, groupName) => {
      if (groupCallState !== 'idle' || callState !== 'idle' || !socketRef.current) return;
      try {
        let stream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: callType === 'video' });
        } catch (mediaErr) {
          if (callType === 'video') {
            stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
          } else {
            throw mediaErr;
          }
        }
        groupStreamRef.current = stream;

        setGroupCallState('active');
        setGroupCallInfo({ groupId, groupName });
        setCallDuration(0);
        callTimerRef.current = setInterval(() => setCallDuration((d) => d + 1), 1000);

        socketRef.current.emit('group_call_join', { groupId });
      } catch (err) {
        console.error('Failed to join group call:', err);
        cleanupGroupCall();
      }
    },
    [groupCallState, callState, cleanupGroupCall]
  );

  const rejectGroupCall = useCallback(() => {
    stopRing();
    playHangup();
    cleanupGroupCall();
  }, [cleanupGroupCall]);

  const leaveGroupCall = useCallback(() => {
    if (socketRef.current && groupCallInfo) {
      socketRef.current.emit('group_call_leave', { groupId: groupCallInfo.groupId });
    }
    stopRing();
    playHangup();
    cleanupGroupCall();
  }, [groupCallInfo, cleanupGroupCall]);

  // Check for active call when viewing a group
  useEffect(() => {
    if (!active || active.kind !== 'group' || !socketRef.current) {
      setActiveGroupCallId(null);
      return;
    }
    socketRef.current.emit('group_call_check', { groupId: active.id }, (resp) => {
      if (resp?.active && groupCallState === 'idle') {
        setActiveGroupCallId(active.id);
      } else {
        setActiveGroupCallId(null);
      }
    });
  }, [active, groupCallState]);

  // ─── Restore session ────────────────────────────────────────────────────
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const saved = localStorage.getItem('chat_auth');
    if (saved) {
      try {
        const { token: t, user } = JSON.parse(saved);
        if (t && user) {
          setToken(t);
          setMe(user);
        }
      } catch {}
    }
    setHydrated(true);
  }, []);

  // ─── Unlock Web Audio after login ───────────────────────────────────────
  useEffect(() => {
    if (!token) return;
    const handler = () => {
      unlockSound();
      window.removeEventListener('click', handler);
      window.removeEventListener('keydown', handler);
    };
    window.addEventListener('click', handler);
    window.addEventListener('keydown', handler);
    unlockSound();
    return () => {
      window.removeEventListener('click', handler);
      window.removeEventListener('keydown', handler);
    };
  }, [token]);

  // ─── Socket ─────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!token) return;
    const socket = io(API_URL, { auth: { token } });
    socketRef.current = socket;

    socket.on('connect_error', (err) => console.error('socket', err.message));

    // Scoped typing indicators. We key by chat (user:<id> or group:<id>:<senderId>)
    // and auto-clear after 4s so a disconnect can't leave the dot spinning.
    socket.on('typing', ({ userId, username, groupId, receiverId }) => {
      // Ignore my own echo (server uses socket.to() so this is mostly defensive).
      if (userId === meRef.current?.id) return;
      const key = groupId ? `group:${groupId}:${userId}` : `user:${userId}`;
      setTypingUsers((prev) => ({
        ...prev,
        [key]: { username, until: Date.now() + 4000 },
      }));
    });

    socket.on('stop_typing', ({ userId, groupId }) => {
      const key = groupId ? `group:${groupId}:${userId}` : `user:${userId}`;
      setTypingUsers((prev) => {
        if (!prev[key]) return prev;
        const next = { ...prev };
        delete next[key];
        return next;
      });
    });

    // Voice-message transcript arrives later than the bubble — patch in place.
    socket.on('transcript_ready', ({ messageId, transcript }) => {
      setMessages((prev) => (Array.isArray(prev) ? prev : []).map((m) =>
        m.id === messageId ? { ...m, transcript } : m,
      ));
    });

    socket.on('direct_message', (msg) => {
      const a = activeRef.current;
      const isIncoming = msg.senderId !== meRef.current?.id;
      const isActive = a?.kind === 'user' && (msg.senderId === a.id || msg.receiverId === a.id);

      if (isIncoming) playMessage();

      if (isActive) {
        setMessages((prev) =>
          (Array.isArray(prev) ? prev : []).some((m) => m.id === msg.id) ? prev : [...prev, msg]
        );
      } else if (isIncoming) {
        setUnreadUsers((prev) => ({
          ...prev,
          [msg.senderId]: (prev[msg.senderId] || 0) + 1,
        }));
        showToast({
          kind: 'user',
          id: msg.senderId,
          title: msg.sender?.username || 'New message',
          body: msg.content,
        });
      }
    });

    socket.on('added_to_group', ({ group, addedBy }) => {
      setGroups((prev) => {
        const arr = Array.isArray(prev) ? prev : [];
        return arr.some((g) => g.id === group.id) ? arr : [...arr, group];
      });
      showToast({
        kind: 'group',
        id: group.id,
        title: `Added to ${group.name}`,
        body: `${addedBy?.username || 'Someone'} added you to the group`,
      });
    });

    socket.on('group_message', (msg) => {
      const a = activeRef.current;
      const isIncoming = msg.senderId !== meRef.current?.id;
      const isActive = a?.kind === 'group' && msg.groupId === a.id;

      if (isIncoming) playMessage();

      if (isActive) {
        setMessages((prev) =>
          (Array.isArray(prev) ? prev : []).some((m) => m.id === msg.id) ? prev : [...prev, msg]
        );
      } else if (isIncoming) {
        setUnreadGroups((prev) => ({
          ...prev,
          [msg.groupId]: (prev[msg.groupId] || 0) + 1,
        }));
        showToast({
          kind: 'group',
          id: msg.groupId,
          title: `${msg.sender?.username || 'Someone'} in group`,
          body: msg.content,
        });
      }
    });

    // ─── Call signaling listeners ─────────────────────────────────────────
    socket.on('incoming_call', ({ from, callerName, offer, callType: ct }) => {
      setCallState('incoming');
      setCallPeer({ id: from, name: callerName, offer });
      setCallType(ct || 'audio');
      startIncomingRing();
    });

    socket.on('call_accepted', async ({ from, answer }) => {
      const pc = peerConnectionRef.current;
      if (pc) {
        await pc.setRemoteDescription(new RTCSessionDescription(answer));
        for (const c of iceCandidateQueue.current) {
          await pc.addIceCandidate(new RTCIceCandidate(c));
        }
        iceCandidateQueue.current = [];
        stopRing();
        playConnect();
        setCallState('active');
        setCallDuration(0);
        callTimerRef.current = setInterval(() => setCallDuration((d) => d + 1), 1000);
      }
    });

    socket.on('call_rejected', () => {
      stopRing();
      playHangup();
      if (peerConnectionRef.current) peerConnectionRef.current.close();
      peerConnectionRef.current = null;
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => t.stop());
        localStreamRef.current = null;
      }
      setCallState('idle');
      setCallPeer(null);
    });

    socket.on('ice_candidate', async ({ candidate }) => {
      const pc = peerConnectionRef.current;
      if (pc && pc.remoteDescription) {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } else {
        iceCandidateQueue.current.push(candidate);
      }
    });

    socket.on('call_ended', () => {
      stopRing();
      playHangup();
      if (peerConnectionRef.current) peerConnectionRef.current.close();
      peerConnectionRef.current = null;
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => t.stop());
        localStreamRef.current = null;
      }
      if (callTimerRef.current) clearInterval(callTimerRef.current);
      callTimerRef.current = null;
      iceCandidateQueue.current = [];
      if (screenStreamRef.current) {
        screenStreamRef.current.getTracks().forEach((t) => t.stop());
        screenStreamRef.current = null;
      }
      cameraVideoTrackRef.current = null;
      setCallState('idle');
      setCallPeer(null);
      setIsMuted(false);
      setCallDuration(0);
      setIsScreenSharing(false);
      setPeerScreenSharing(false);
    });

    socket.on('screen_share_started', () => setPeerScreenSharing(true));
    socket.on('screen_share_stopped', () => setPeerScreenSharing(false));

    // ─── Group call signaling listeners (WhatsApp-style) ──────────────────

    // Incoming call ring
    socket.on('group_call_ring', ({ groupId, groupName, callerId, callerName, participants }) => {
      if (groupCallState !== 'idle' && groupCallInfoRef.current?.groupId === groupId) return;
      setGroupCallState('ringing');
      setGroupCallInfo({ groupId, groupName, callerName, callerId });
      setGroupCallParticipants(participants || {});
      startIncomingRing();
    });

    // Updated participant state
    socket.on('group_call_state', ({ groupId, groupName, participants, startTime }) => {
      setGroupCallParticipants(participants || {});
      if (groupCallInfoRef.current?.groupId === groupId && groupName) {
        setGroupCallInfo((prev) => prev ? { ...prev, groupName } : prev);
      }
      // If viewing this group, update join button
      if (activeRef.current?.kind === 'group' && activeRef.current?.id === groupId) {
        setActiveGroupCallId(groupId);
      }
    });

    // New peer joined — if we're in the call, create offer for them
    socket.on('group_call_peer_joined', async ({ from, username: peerName, groupId }) => {
      if (!groupStreamRef.current || groupPCsRef.current[from]) return;
      stopRing();
      playConnect();
      try {
        const pc = createGroupPC(from);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        socketRef.current?.emit('group_call_offer', {
          to: from,
          offer,
          groupId,
        });
      } catch (err) {
        console.error('Failed to create offer for joiner:', err);
      }
    });

    // Receive offer from existing participant
    socket.on('group_call_offer', async ({ from, username: peerName, offer, groupId }) => {
      if (!groupStreamRef.current) return;
      try {
        const pc = createGroupPC(from);
        await pc.setRemoteDescription(new RTCSessionDescription(offer));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);

        const q = groupIceQueues.current[from] || [];
        for (const c of q) await pc.addIceCandidate(new RTCIceCandidate(c));
        groupIceQueues.current[from] = [];

        socketRef.current?.emit('group_call_answer', {
          to: from,
          answer,
          groupId,
        });
      } catch (err) {
        console.error('Failed to handle group offer:', err);
      }
    });

    // Receive answer
    socket.on('group_call_answer', async ({ from, answer }) => {
      const pc = groupPCsRef.current[from];
      if (pc) {
        await pc.setRemoteDescription(new RTCSessionDescription(answer));
        const q = groupIceQueues.current[from] || [];
        for (const c of q) await pc.addIceCandidate(new RTCIceCandidate(c));
        groupIceQueues.current[from] = [];
      }
    });

    // ICE candidate
    socket.on('group_ice_candidate', async ({ from, candidate }) => {
      const pc = groupPCsRef.current[from];
      if (pc && pc.remoteDescription) {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } else {
        if (!groupIceQueues.current[from]) groupIceQueues.current[from] = [];
        groupIceQueues.current[from].push(candidate);
      }
    });

    // Peer left the call
    socket.on('group_call_peer_left', ({ from }) => {
      const pc = groupPCsRef.current[from];
      if (pc) { pc.close(); delete groupPCsRef.current[from]; }
      if (groupAudiosRef.current[from]) {
        groupAudiosRef.current[from].srcObject = null;
        groupAudiosRef.current[from].remove();
        delete groupAudiosRef.current[from];
      }
    });

    // Call fully ended (no participants left)
    socket.on('group_call_ended', ({ groupId }) => {
      stopRing();
      playHangup();
      Object.values(groupPCsRef.current).forEach((pc) => pc.close());
      groupPCsRef.current = {};
      Object.values(groupAudiosRef.current).forEach((el) => { el.srcObject = null; el.remove(); });
      groupAudiosRef.current = {};
      groupIceQueues.current = {};
      if (groupStreamRef.current) {
        groupStreamRef.current.getTracks().forEach((t) => t.stop());
        groupStreamRef.current = null;
      }
      if (callTimerRef.current) clearInterval(callTimerRef.current);
      callTimerRef.current = null;
      setGroupCallState('idle');
      setGroupCallInfo(null);
      setGroupCallParticipants({});
      setActiveGroupCallId(null);
      setIsMuted(false);
      setCallDuration(0);
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [token]);

  // ─── Fetchers ───────────────────────────────────────────────────────────
  const fetchUsers = useCallback(async () => {
    if (!token) return;
    try {
      const r = await fetch(`${API_URL}/api/auth/users`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const d = await r.json();
      if (d.status) setUsers(d.users || []);
    } catch {}
  }, [token]);

  const fetchGroups = useCallback(async () => {
    if (!token) return;
    try {
      const r = await fetch(`${API_URL}/api/auth/groups`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const d = await r.json();
      if (d.status) setGroups(d.groups || []);
    } catch {}
  }, [token]);

  // Initial load after auth
  useEffect(() => {
    if (!token) return;
    fetchUsers();
    fetchGroups();
  }, [token, fetchUsers, fetchGroups]);

  // ─── Clear unread count for the active conversation ────────────────────
  useEffect(() => {
    if (!active) return;
    if (active.kind === 'user') {
      setUnreadUsers((prev) => {
        if (!prev[active.id]) return prev;
        const next = { ...prev };
        delete next[active.id];
        return next;
      });
    } else {
      setUnreadGroups((prev) => {
        if (!prev[active.id]) return prev;
        const next = { ...prev };
        delete next[active.id];
        return next;
      });
    }
  }, [active]);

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

  const avatarFileRef = useRef(null);

  const handleAvatarUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !token) return;
    const formData = new FormData();
    formData.append('avatar', file);
    try {
      const r = await fetch(`${API_URL}/api/auth/avatar`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      const d = await r.json();
      if (d.status && d.avatar) {
        const updated = { ...me, avatar: d.avatar };
        setMe(updated);
        localStorage.setItem('chat_auth', JSON.stringify({ token, user: updated }));
        showToast({ kind: 'user', id: 0, title: 'Avatar updated', body: 'Your profile picture has been changed' });
      }
    } catch {
      showToast({ kind: 'user', id: 0, title: 'Upload failed', body: 'Could not upload avatar' });
    }
    e.target.value = '';
  };

  const avatarUrl = (path) => path ? `${API_URL}${path}` : null;

  // ─── Send message ───────────────────────────────────────────────────────
  const send = useCallback(async () => {
    if (!draft.trim() || !active || !token || sending) return;
    setSending(true);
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
          (Array.isArray(prev) ? prev : []).some((m) => m.id === d.message.id) ? prev : [...prev, d.message]
        );
        setDraft('');
      }
    } catch {
    } finally {
      setSending(false);
    }
  }, [draft, active, token, sending]);

  const handleKeyPress = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!token) handleAuthSubmit();
      else send();
    }
  };

  // ─── Typing emit (debounced) ────────────────────────────────────────────
  // We send a `typing` only on the first keystroke of a burst, then a
  // `stop_typing` ~2.5s after the user stops. This keeps the wire chatter
  // low — one event per typing burst, not per keystroke.
  const typingSentRef = useRef(false);
  const typingTimerRef = useRef(null);
  const emitTypingForActive = useCallback(() => {
    const a = activeRef.current;
    const socket = socketRef.current;
    if (!a || !socket) return;
    const payload = a.kind === 'group' ? { groupId: a.id } : { receiverId: a.id };
    if (!typingSentRef.current) {
      socket.emit('typing', payload);
      typingSentRef.current = true;
    }
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => {
      socket.emit('stop_typing', payload);
      typingSentRef.current = false;
    }, 2500);
  }, []);

  // When the user changes conversations, drop any lingering "I'm typing".
  useEffect(() => {
    typingSentRef.current = false;
    if (typingTimerRef.current) {
      clearTimeout(typingTimerRef.current);
      typingTimerRef.current = null;
    }
  }, [active]);

  // Visible typing indicator for the current chat — filters the global map.
  const activeTypingNames = (() => {
    const now = Date.now();
    if (!active) return [];
    const out = [];
    for (const [key, val] of Object.entries(typingUsers)) {
      if (val.until < now) continue;
      if (active.kind === 'user' && key === `user:${active.id}`) out.push(val.username);
      else if (active.kind === 'group' && key.startsWith(`group:${active.id}:`)) out.push(val.username);
    }
    return out;
  })();

  // Append a freshly-sent voice message (from VoiceRecorder) so the sender
  // sees their own bubble instantly. The server also broadcasts it via
  // `direct_message` / `group_message` which the existing handlers dedupe on id.
  const handleVoiceSent = useCallback((msg) => {
    setMessages((prev) => {
      const arr = Array.isArray(prev) ? prev : [];
      return arr.some((m) => m.id === msg.id) ? arr : [...arr, msg];
    });
  }, []);

  // ─── Group actions ──────────────────────────────────────────────────────
  const loadGroupDetails = useCallback(
    async (groupId) => {
      if (!token) return;
      try {
        const r = await fetch(`${API_URL}/api/auth/groups/${groupId}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const d = await r.json();
        if (d.status) setGroupDetails(d.group);
      } catch {}
    },
    [token]
  );

  // Reset group details when switching conversation; do NOT auto-fetch
  useEffect(() => {
    setGroupDetails(null);
    setShowMembers(false);
    setShowAddMember(false);
  }, [active]);

  const addMembers = async () => {
    if (!active || active.kind !== 'group' || addMemberSelection.length === 0 || addingMembers) return;
    setAddingMembers(true);
    try {
      const r = await fetch(`${API_URL}/api/auth/groups/${active.id}/members`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ userIds: addMemberSelection }),
      });
      const d = await r.json();
      if (d.status) {
        setAddMemberSelection([]);
        setShowAddMember(false);
        loadGroupDetails(active.id);
      } else {
        alert(d.message || 'Failed to add members');
      }
    } catch {
      alert('Network error');
    } finally {
      setAddingMembers(false);
    }
  };

  const createGroup = async () => {
    if (!newGroupName.trim() || creatingGroup) return;
    setCreatingGroup(true);
    try {
      const r = await fetch(`${API_URL}/api/auth/groups`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name: newGroupName.trim(),
          description: newGroupDesc.trim(),
          memberIds: newGroupMembers,
        }),
      });
      const d = await r.json();
      if (d.status) {
        setGroups((prev) => [...prev, d.group]);
        setShowCreateGroup(false);
        setNewGroupName('');
        setNewGroupDesc('');
        setNewGroupMembers([]);
      } else {
        alert(d.message || 'Failed to create group');
      }
    } catch {
      alert('Network error');
    } finally {
      setCreatingGroup(false);
    }
  };

  // ─── Render: splash while hydrating from localStorage ──────────────────
  if (!hydrated) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-500 via-purple-500 to-pink-500 flex items-center justify-center">
        <div className="w-12 h-12 border-4 border-white/30 border-t-white rounded-full animate-spin" />
      </div>
    );
  }

  // ─── Render: Auth screen ────────────────────────────────────────────────
  if (!token || !me) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-500 via-purple-500 to-pink-500 flex items-center justify-center p-4">
        <div className="bg-white rounded-3xl shadow-2xl p-6 md:p-8 w-full max-w-md mx-4 md:mx-0">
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

            <OAuthButtons apiUrl={API_URL} />
          </div>
        </div>
      </div>
    );
  }

  // ─── Render: Chat ───────────────────────────────────────────────────────
  const list = tab === 'users' ? users : groups;

  return (
    <div className="h-[100dvh] bg-gray-100 flex">
      {/* Sidebar — full width on mobile, fixed width on desktop. Hidden on mobile when chat is open */}
      <aside className={`bg-white border-r border-gray-200 flex flex-col w-full md:w-80 md:flex ${active ? 'hidden md:flex' : 'flex'}`}>
        {/* User header */}
        <div className="p-3 md:p-4 border-b border-gray-200 flex items-center justify-between bg-gradient-to-r from-blue-500 to-purple-600 text-white">
          <div className="flex items-center gap-2 md:gap-3 min-w-0">
            <input type="file" ref={avatarFileRef} onChange={handleAvatarUpload} accept="image/*" className="hidden" />
            <button
              onClick={() => avatarFileRef.current?.click()}
              className="w-9 h-9 md:w-10 md:h-10 rounded-full flex items-center justify-center font-semibold text-sm md:text-base flex-shrink-0 overflow-hidden bg-white/20 hover:ring-2 hover:ring-white/50 transition"
              title="Change avatar"
            >
              {me.avatar ? (
                <img src={avatarUrl(me.avatar)} alt="" className="w-full h-full object-cover" />
              ) : (
                me.username?.[0]?.toUpperCase()
              )}
            </button>
            <div className="min-w-0">
              <div className="font-semibold truncate text-sm md:text-base">{me.username}</div>
              <div className="text-[11px] md:text-xs text-white/80 truncate">{me.email}</div>
            </div>
          </div>
          <div className="flex gap-2">
            <button
              onClick={async () => {
                try {
                  const s = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
                  s.getTracks().forEach(t => t.stop());
                  showToast({ kind: 'user', id: 0, title: 'Permissions granted', body: 'Camera and mic are ready' });
                } catch (err) {
                  showToast({ kind: 'user', id: 0, title: 'Permission failed', body: err.message });
                }
              }}
              className="text-xs px-2 py-1.5 bg-white/20 hover:bg-white/30 rounded-full transition"
              title="Allow camera & mic"
            >
              📷
            </button>
            <button
              onClick={handleLogout}
              className="text-xs px-3 py-1.5 bg-white/20 hover:bg-white/30 rounded-full transition"
            >
              Logout
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-gray-200">
          <button
            onClick={() => {
              setTab('users');
              setActive(null);
              fetchUsers();
            }}
            className={`flex-1 py-3 text-sm font-medium transition ${
              tab === 'users'
                ? 'text-blue-600 border-b-2 border-blue-600 bg-blue-50'
                : 'text-gray-600 hover:bg-gray-50'
            }`}
          >
            <span className="inline-flex items-center gap-2">
              Users ({users.length})
              {Object.keys(unreadUsers).length > 0 && (
                <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1.5 bg-red-500 text-white text-[10px] font-bold rounded-full">
                  {Object.values(unreadUsers).reduce((a, b) => a + b, 0)}
                </span>
              )}
            </span>
          </button>
          <button
            onClick={() => {
              setTab('groups');
              setActive(null);
              fetchGroups();
            }}
            className={`flex-1 py-3 text-sm font-medium transition ${
              tab === 'groups'
                ? 'text-blue-600 border-b-2 border-blue-600 bg-blue-50'
                : 'text-gray-600 hover:bg-gray-50'
            }`}
          >
            <span className="inline-flex items-center gap-2">
              Groups ({groups.length})
              {Object.keys(unreadGroups).length > 0 && (
                <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1.5 bg-red-500 text-white text-[10px] font-bold rounded-full">
                  {Object.values(unreadGroups).reduce((a, b) => a + b, 0)}
                </span>
              )}
            </span>
          </button>
        </div>

        {/* New group button */}
        {tab === 'groups' && (
          <div className="px-4 py-2 border-b border-gray-200">
            <button
              onClick={() => setShowCreateGroup(true)}
              className="w-full py-2 bg-gradient-to-r from-green-500 to-teal-600 text-white rounded-lg font-medium text-sm hover:shadow"
            >
              + New Group
            </button>
          </div>
        )}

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
                    avatar: item.avatar || null,
                  })
                }
                className={`w-full text-left px-4 py-3 flex items-center gap-3 border-b border-gray-100 transition ${
                  isActive ? 'bg-blue-50' : 'hover:bg-gray-50'
                }`}
              >
                <div className="relative flex-shrink-0">
                  <div
                    className={`w-11 h-11 rounded-full flex items-center justify-center text-white font-semibold overflow-hidden ${
                      tab === 'users'
                        ? 'bg-gradient-to-br from-purple-400 to-pink-500'
                        : 'bg-gradient-to-br from-green-400 to-teal-500'
                    }`}
                  >
                    {tab === 'users' && item.avatar ? (
                      <img src={avatarUrl(item.avatar)} alt="" className="w-full h-full object-cover" />
                    ) : (
                      name?.[0]?.toUpperCase() || '?'
                    )}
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
                {(() => {
                  const count =
                    tab === 'users' ? unreadUsers[id] : unreadGroups[id];
                  if (!count) return null;
                  return (
                    <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 bg-red-500 text-white text-[11px] font-bold rounded-full flex-shrink-0">
                      {count > 99 ? '99+' : count}
                    </span>
                  );
                })()}
              </button>
            );
          })}
        </div>
      </aside>

      {/* Chat area — hidden on mobile when no chat selected */}
      <main className={`flex-1 flex flex-col ${active ? 'flex' : 'hidden md:flex'}`}>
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
            <header className="bg-white border-b border-gray-200 px-3 md:px-6 py-3 md:py-4 flex items-center gap-2 md:gap-3 shadow-sm">
              {/* Back button (mobile only) */}
              <button
                onClick={() => setActive(null)}
                className="md:hidden p-1.5 -ml-1 rounded-full hover:bg-gray-100 text-gray-600"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                </svg>
              </button>
              <div
                className={`w-9 h-9 md:w-11 md:h-11 rounded-full flex items-center justify-center text-white font-semibold text-sm md:text-base overflow-hidden ${
                  active.kind === 'user'
                    ? 'bg-gradient-to-br from-purple-400 to-pink-500'
                    : 'bg-gradient-to-br from-green-400 to-teal-500'
                }`}
              >
                {active.avatar ? (
                  <img src={avatarUrl(active.avatar)} alt="" className="w-full h-full object-cover" />
                ) : (
                  active.name?.[0]?.toUpperCase()
                )}
              </div>
              <div className="flex-1">
                <h2 className="font-semibold text-gray-800">{active.name}</h2>
                <p className="text-xs text-gray-500">
                  {active.kind === 'user'
                    ? 'Direct message'
                    : groupDetails?.members
                    ? `${groupDetails.members.length} members`
                    : 'Group chat'}
                </p>
              </div>
              {/* Audio + Video call buttons */}
              {active.kind === 'user' && (
                <div className="flex gap-1.5 md:gap-2 flex-shrink-0">
                  <button
                    onClick={() => startCall(active.id, active.name, 'video')}
                    disabled={callState !== 'idle'}
                    className="p-2 md:p-2.5 rounded-full bg-blue-500 active:bg-blue-700 hover:bg-blue-600 text-white transition disabled:opacity-50"
                    title="Video call"
                  >
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                    </svg>
                  </button>
                  <button
                    onClick={() => startCall(active.id, active.name, 'audio')}
                    disabled={callState !== 'idle'}
                    className="p-2 md:p-2.5 rounded-full bg-green-500 active:bg-green-700 hover:bg-green-600 text-white transition disabled:opacity-50"
                    title="Audio call"
                  >
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                    </svg>
                  </button>
                </div>
              )}
              {active.kind === 'group' && (
                <div className="flex gap-2">
                  {activeGroupCallId === active.id && groupCallState === 'idle' ? (
                    <button
                      onClick={() => joinGroupCall(active.id, active.name)}
                      className="px-4 py-2 bg-green-500 hover:bg-green-600 text-white rounded-lg text-sm font-medium animate-pulse transition"
                    >
                      Join Call
                    </button>
                  ) : (
                    <>
                      <button
                        onClick={() => { setCallType('video'); startGroupCall(active.id, active.name); }}
                        disabled={callState !== 'idle' || groupCallState !== 'idle'}
                        className="p-2.5 rounded-full bg-blue-500 hover:bg-blue-600 text-white transition disabled:opacity-50 disabled:cursor-not-allowed"
                        title="Group video call"
                      >
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                        </svg>
                      </button>
                      <button
                        onClick={() => { setCallType('audio'); startGroupCall(active.id, active.name); }}
                        disabled={callState !== 'idle' || groupCallState !== 'idle'}
                        className="p-2.5 rounded-full bg-green-500 hover:bg-green-600 text-white transition disabled:opacity-50 disabled:cursor-not-allowed"
                        title="Group audio call"
                      >
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                        </svg>
                      </button>
                    </>
                  )}
                  <button
                    onClick={() => {
                      const next = !showMembers;
                      setShowMembers(next);
                      if (next && !groupDetails) loadGroupDetails(active.id);
                    }}
                    className="px-3 py-1.5 text-sm font-medium text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg"
                  >
                    Members
                  </button>
                  <button
                    onClick={() => {
                      setAddMemberSelection([]);
                      setShowAddMember(true);
                      fetchUsers();
                      loadGroupDetails(active.id);
                    }}
                    className="px-3 py-1.5 text-sm font-medium text-white bg-gradient-to-r from-blue-500 to-purple-600 rounded-lg"
                  >
                    + Add
                  </button>
                </div>
              )}
            </header>

            {/* Members panel */}
            {active.kind === 'group' && showMembers && groupDetails && (
              <div className="bg-white border-b border-gray-200 px-6 py-3">
                <div className="text-xs font-semibold text-gray-500 uppercase mb-2">
                  Members
                </div>
                <div className="flex flex-wrap gap-2">
                  {(groupDetails.members || []).map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center gap-2 bg-gray-100 rounded-full pl-1 pr-3 py-1"
                    >
                      <div className="w-6 h-6 bg-gradient-to-br from-purple-400 to-pink-500 rounded-full flex items-center justify-center text-white text-xs font-semibold">
                        {m.username?.[0]?.toUpperCase()}
                      </div>
                      <span className="text-sm text-gray-700">{m.username}</span>
                      {m.id === groupDetails.createdBy && (
                        <span className="text-[10px] text-blue-600 font-medium">admin</span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Messages */}
            <div className="flex-1 overflow-y-auto px-3 md:px-6 py-2 md:py-4 space-y-1 md:space-y-3 bg-gray-50">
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
                      <div className="w-8 h-8 bg-gradient-to-br from-purple-400 to-pink-500 rounded-full flex items-center justify-center text-white text-xs font-semibold flex-shrink-0 overflow-hidden">
                        {msg.sender?.avatar ? (
                          <img src={avatarUrl(msg.sender.avatar)} alt="" className="w-full h-full object-cover" />
                        ) : (
                          msg.sender?.username?.[0]?.toUpperCase() || '?'
                        )}
                      </div>
                    )}
                    <div className={`max-w-[75%] md:max-w-xs lg:max-w-md ${isOwn ? 'order-first' : ''}`}>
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
                        {msg.attachmentType === 'audio' && msg.attachmentPath ? (
                          <AudioMessage
                            apiUrl={API_URL}
                            attachmentPath={msg.attachmentPath}
                            transcript={msg.transcript}
                            isOwn={isOwn}
                          />
                        ) : (
                          <p className="break-words whitespace-pre-wrap">{msg.content}</p>
                        )}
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

            {/* Typing indicator (scoped to active chat) */}
            {activeTypingNames.length > 0 && (
              <div className="px-4 py-1 text-xs text-gray-500 italic" data-testid="typing-indicator">
                {activeTypingNames.length === 1
                  ? `${activeTypingNames[0]} is typing…`
                  : `${activeTypingNames.slice(0, 2).join(', ')} are typing…`}
              </div>
            )}

            {/* Input */}
            <div className="bg-white border-t border-gray-200 px-3 md:px-6 py-2 md:py-4">
              <div className="flex items-center gap-2 md:gap-3">
                <VoiceRecorder
                  apiUrl={API_URL}
                  token={token}
                  active={active}
                  onSent={handleVoiceSent}
                  disabled={!active}
                />
                <input
                  type="text"
                  placeholder="Type a message..."
                  value={draft}
                  onChange={(e) => { setDraft(e.target.value); emitTypingForActive(); }}
                  onKeyDown={handleKeyPress}
                  onFocus={() => setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 300)}
                  className="flex-1 px-3 md:px-4 py-2.5 md:py-3 bg-gray-100 rounded-full focus:outline-none focus:ring-2 focus:ring-blue-500 text-gray-800 text-sm md:text-base"
                  data-testid="message-input"
                />
                <button
                  onClick={send}
                  disabled={!draft.trim() || sending}
                  className="p-2.5 md:px-6 md:py-3 bg-gradient-to-r from-blue-500 to-purple-600 text-white rounded-full font-semibold hover:shadow-lg transition disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <span className="hidden md:inline">{sending ? 'Sending...' : 'Send'}</span>
                  <svg className="w-5 h-5 md:hidden" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
                  </svg>
                </button>
              </div>
            </div>
          </>
        )}
      </main>

      {/* ─── Add Member Modal ─────────────────────────────────────────── */}
      {showAddMember && active?.kind === 'group' && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md max-h-[80vh] flex flex-col">
            <div className="px-6 py-4 border-b border-gray-200">
              <h3 className="font-semibold text-gray-800">Add Members to {active.name}</h3>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-2">
              {users
                .filter(
                  (u) => !(groupDetails?.members || []).some((m) => m.id === u.id)
                )
                .map((u) => {
                  const checked = addMemberSelection.includes(u.id);
                  return (
                    <label
                      key={u.id}
                      className="flex items-center gap-3 p-2 hover:bg-gray-50 rounded-lg cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          setAddMemberSelection((prev) =>
                            e.target.checked
                              ? [...prev, u.id]
                              : prev.filter((id) => id !== u.id)
                          );
                        }}
                      />
                      <div className="w-8 h-8 bg-gradient-to-br from-purple-400 to-pink-500 rounded-full flex items-center justify-center text-white text-xs font-semibold">
                        {u.username[0]?.toUpperCase()}
                      </div>
                      <span className="text-sm text-gray-800">{u.username}</span>
                    </label>
                  );
                })}
              {users.filter(
                (u) => !(groupDetails?.members || []).some((m) => m.id === u.id)
              ).length === 0 && (
                <p className="text-sm text-gray-500 text-center py-4">
                  All users are already members
                </p>
              )}
            </div>
            <div className="px-6 py-4 border-t border-gray-200 flex gap-2 justify-end">
              <button
                onClick={() => setShowAddMember(false)}
                className="px-4 py-2 text-sm text-gray-700 hover:bg-gray-100 rounded-lg"
              >
                Cancel
              </button>
              <button
                onClick={addMembers}
                disabled={addMemberSelection.length === 0 || addingMembers}
                className="px-4 py-2 text-sm text-white bg-gradient-to-r from-blue-500 to-purple-600 rounded-lg disabled:opacity-50"
              >
                {addingMembers ? 'Adding...' : `Add (${addMemberSelection.length})`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Hidden remote audio (for audio-only calls) */}
      <audio ref={remoteAudioRef} autoPlay className="hidden" />

      {/* ─── Outgoing Call Popup ──────────────────────────────────────── */}
      {callState === 'outgoing' && callPeer && (
        <div className="fixed top-4 right-4 md:top-6 md:right-6 z-50 w-[calc(100%-2rem)] md:w-80 bg-gray-900 rounded-2xl shadow-2xl overflow-hidden border border-gray-700">
          <div className="h-1 bg-gradient-to-r from-green-400 to-green-600" />
          <div className="p-5 flex items-center gap-4">
            <div className="w-12 h-12 bg-gradient-to-br from-green-400 to-green-600 rounded-full flex items-center justify-center flex-shrink-0">
              <svg className="w-6 h-6 text-white animate-pulse" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
              </svg>
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-white font-semibold truncate">{callPeer.name}</p>
              <p className="text-gray-400 text-sm">{callType === 'video' ? 'Video calling...' : 'Calling...'}</p>
            </div>
            <button
              onClick={endCall}
              className="w-10 h-10 rounded-full bg-red-500 hover:bg-red-600 text-white flex items-center justify-center flex-shrink-0"
            >
              <svg className="w-5 h-5 rotate-[135deg]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
              </svg>
            </button>
          </div>
        </div>
      )}

      {/* ─── Incoming Call Popup ──────────────────────────────────────── */}
      {callState === 'incoming' && callPeer && (
        <div className="fixed top-4 right-4 md:top-6 md:right-6 z-50 w-[calc(100%-2rem)] md:w-80 bg-gray-900 rounded-2xl shadow-2xl overflow-hidden border border-gray-700">
          <div className="h-1 bg-gradient-to-r from-blue-400 to-purple-600" />
          <div className="p-5">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 bg-gradient-to-br from-blue-400 to-purple-600 rounded-full flex items-center justify-center flex-shrink-0 animate-pulse">
                <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                </svg>
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-white font-semibold truncate">{callPeer.name}</p>
                <p className="text-gray-400 text-sm">Incoming {callType} call...</p>
              </div>
            </div>
            <div className="flex gap-3 mt-4">
              <button
                onClick={() => rejectCall(callPeer.id)}
                className="flex-1 py-2.5 rounded-xl bg-red-500 hover:bg-red-600 text-white text-sm font-semibold transition"
              >
                Decline
              </button>
              <button
                onClick={() => acceptCall(callPeer.id, callPeer.offer)}
                className="flex-1 py-2.5 rounded-xl bg-green-500 hover:bg-green-600 text-white text-sm font-semibold transition"
              >
                Accept
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── Active 1-to-1 Call Popup (draggable, min/max) ──────────── */}
      {callState === 'active' && callPeer && (
        <div
          ref={popupRef}
          className={`fixed z-50 bg-gray-900 shadow-2xl overflow-hidden border border-gray-700 select-none ${
            callPopupMode === 'max'
              ? 'inset-0 rounded-none'
              : callPopupMode === 'mini'
              ? 'rounded-full'
              : 'rounded-2xl'
          }`}
          style={
            callPopupMode === 'max'
              ? {}
              : callPopupPos.x || callPopupPos.y
              ? { left: callPopupPos.x, top: callPopupPos.y }
              : { bottom: 24, right: 24 }
          }
        >
          {/* Minimized: just a circle */}
          {callPopupMode === 'mini' && (
            <div
              className="w-14 h-14 bg-green-500 rounded-full flex items-center justify-center cursor-grab active:cursor-grabbing"
              onMouseDown={onDragStart}
              onClick={() => setCallPopupMode('normal')}
            >
              <span className="text-white font-bold text-lg">{callPeer.name?.[0]?.toUpperCase()}</span>
            </div>
          )}

          {/* Normal */}
          {callPopupMode === 'normal' && (
            <div className={callType === 'video' ? 'w-80' : 'w-72'}>
              <div
                className="h-1 bg-gradient-to-r from-green-400 to-green-600 cursor-grab active:cursor-grabbing"
                onMouseDown={onDragStart}
              />
              <div className="flex items-center justify-end gap-1 px-2 pt-2 cursor-grab active:cursor-grabbing" onMouseDown={onDragStart}>
                <button onClick={() => setCallPopupMode('mini')} className="w-5 h-5 rounded-full bg-yellow-500 hover:bg-yellow-400 flex items-center justify-center text-[9px] text-yellow-900 font-bold" title="Minimize">−</button>
                <button onClick={() => setCallPopupMode('max')} className="w-5 h-5 rounded-full bg-green-500 hover:bg-green-400 flex items-center justify-center text-[9px] text-green-900 font-bold" title="Maximize">⤢</button>
              </div>
              {callType === 'video' && (
                <div className="relative mx-3 mt-2 rounded-lg overflow-hidden bg-black" style={{ aspectRatio: '16/9' }}>
                  <video ref={remoteVideoRef} autoPlay playsInline className="w-full h-full object-cover" />
                  <video ref={localVideoRef} autoPlay playsInline muted className="absolute bottom-2 right-2 w-20 h-15 rounded-md object-cover border-2 border-white/30" />
                  <div className="absolute top-2 left-2 bg-black/60 rounded px-2 py-0.5">
                    <span className="text-white text-xs font-mono">{formatDuration(callDuration)}</span>
                  </div>
                  {(isScreenSharing || peerScreenSharing) && (
                    <div data-testid="screen-share-indicator" className="absolute top-2 right-2 bg-blue-600/90 rounded px-2 py-0.5 flex items-center gap-1">
                      <svg className="w-3 h-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" /></svg>
                      <span className="text-white text-[10px] font-semibold">{isScreenSharing ? 'Sharing screen' : 'Peer is sharing'}</span>
                    </div>
                  )}
                </div>
              )}
              <div className="p-4 pt-2 flex items-center gap-3">
                {callType !== 'video' && (
                  <div className="w-10 h-10 bg-gradient-to-br from-purple-400 to-pink-500 rounded-full flex items-center justify-center text-white font-bold text-sm flex-shrink-0">
                    {callPeer.name?.[0]?.toUpperCase() || '?'}
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <p className="text-white font-semibold text-sm truncate">{callPeer.name}</p>
                  {callType !== 'video' && <p className="text-green-400 text-xs font-mono">{formatDuration(callDuration)}</p>}
                </div>
                <button onClick={toggleMute} className={`w-8 h-8 rounded-full flex items-center justify-center transition ${isMuted ? 'bg-white text-gray-900' : 'bg-gray-700 hover:bg-gray-600 text-white'}`}>
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    {isMuted
                      ? <><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2" /></>
                      : <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />}
                  </svg>
                </button>
                {callType === 'video' && callState === 'active' && (
                  <button
                    data-testid="screen-share-toggle"
                    onClick={toggleScreenShare}
                    title={isScreenSharing ? 'Stop sharing' : 'Share screen'}
                    className={`w-8 h-8 rounded-full flex items-center justify-center transition ${isScreenSharing ? 'bg-blue-500 hover:bg-blue-600 text-white' : 'bg-gray-700 hover:bg-gray-600 text-white'}`}
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                    </svg>
                  </button>
                )}
                <button onClick={endCall} className="w-8 h-8 rounded-full bg-red-500 hover:bg-red-600 text-white flex items-center justify-center">
                  <svg className="w-4 h-4 rotate-[135deg]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                  </svg>
                </button>
              </div>
            </div>
          )}

          {/* Maximized: full-screen */}
          {callPopupMode === 'max' && (
            <div className="h-full flex flex-col bg-gradient-to-b from-gray-900 to-gray-800 relative">
              <div className="absolute top-4 right-4 z-10 flex gap-1">
                <button onClick={() => setCallPopupMode('mini')} className="w-6 h-6 rounded-full bg-yellow-500 hover:bg-yellow-400 flex items-center justify-center text-xs text-yellow-900 font-bold" title="Minimize">−</button>
                <button onClick={() => setCallPopupMode('normal')} className="w-6 h-6 rounded-full bg-green-500 hover:bg-green-400 flex items-center justify-center text-xs text-green-900 font-bold" title="Restore">⤡</button>
              </div>
              {callType === 'video' ? (
                <div className="flex-1 relative bg-black">
                  <video ref={remoteVideoRef} autoPlay playsInline className="w-full h-full object-contain" />
                  <video ref={localVideoRef} autoPlay playsInline muted className="absolute bottom-4 right-4 w-40 rounded-lg object-cover border-2 border-white/30" style={{ aspectRatio: '4/3' }} />
                  <div className="absolute top-4 left-4 bg-black/60 rounded-lg px-3 py-1">
                    <p className="text-white font-semibold">{callPeer.name}</p>
                    <p className="text-green-400 text-sm font-mono">{formatDuration(callDuration)}</p>
                  </div>
                </div>
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center gap-4">
                  <div className="w-24 h-24 bg-gradient-to-br from-purple-400 to-pink-500 rounded-full flex items-center justify-center text-white text-3xl font-bold">
                    {callPeer.name?.[0]?.toUpperCase() || '?'}
                  </div>
                  <h2 className="text-white text-2xl font-bold">{callPeer.name}</h2>
                  <p className="text-green-400 font-mono">{formatDuration(callDuration)}</p>
                </div>
              )}
              <div className="flex justify-center gap-6 pb-12">
                <button onClick={toggleMute} className={`w-14 h-14 rounded-full flex items-center justify-center transition ${isMuted ? 'bg-white text-gray-900' : 'bg-gray-600 hover:bg-gray-500 text-white'}`}>
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    {isMuted
                      ? <><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2" /></>
                      : <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />}
                  </svg>
                </button>
                <button onClick={endCall} className="w-16 h-16 rounded-full bg-red-500 hover:bg-red-600 text-white flex items-center justify-center shadow-lg shadow-red-500/30">
                  <svg className="w-8 h-8 rotate-[135deg]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                  </svg>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ─── Incoming Group Call Popup ───────────────────────────────── */}
      {groupCallState === 'ringing' && groupCallInfo && (
        <div className="fixed top-4 right-4 md:top-6 md:right-6 z-50 w-[calc(100%-2rem)] md:w-80 bg-gray-900 rounded-2xl shadow-2xl overflow-hidden border border-gray-700">
          <div className="h-1 bg-gradient-to-r from-green-400 to-teal-500" />
          <div className="p-5">
            <p className="text-green-400 text-xs font-semibold uppercase tracking-wider">Incoming Group Call</p>
            <h3 className="text-white font-bold text-lg mt-1">{groupCallInfo.groupName || 'Group Call'}</h3>
            <p className="text-gray-400 text-sm">{groupCallInfo.callerName} is calling...</p>
            <div className="flex gap-3 mt-4">
              <button
                onClick={rejectGroupCall}
                className="flex-1 py-2.5 rounded-xl bg-red-500 hover:bg-red-600 text-white text-sm font-semibold transition"
              >
                Decline
              </button>
              <button
                onClick={acceptGroupCall}
                className="flex-1 py-2.5 rounded-xl bg-green-500 hover:bg-green-600 text-white text-sm font-semibold transition"
              >
                Accept
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── Active Group Call Popup (draggable, min/max) ──────────── */}
      {groupCallState === 'active' && groupCallInfo && (
        <div
          ref={popupRef}
          className={`fixed z-50 bg-gray-900 shadow-2xl overflow-hidden border border-gray-700 select-none ${
            callPopupMode === 'max'
              ? 'inset-0 rounded-none'
              : callPopupMode === 'mini'
              ? 'rounded-full'
              : 'rounded-2xl'
          }`}
          style={
            callPopupMode === 'max'
              ? {}
              : callPopupPos.x || callPopupPos.y
              ? { left: callPopupPos.x, top: callPopupPos.y }
              : { bottom: 24, right: 24 }
          }
        >
          {/* Mini: green circle with participant count */}
          {callPopupMode === 'mini' && (
            <div
              className="w-14 h-14 bg-green-500 rounded-full flex items-center justify-center cursor-grab active:cursor-grabbing"
              onMouseDown={onDragStart}
              onClick={() => setCallPopupMode('normal')}
            >
              <span className="text-white font-bold text-sm">{Object.keys(groupCallParticipants).length}</span>
            </div>
          )}

          {/* Normal */}
          {callPopupMode === 'normal' && (
            <div className="w-80">
              <div className="h-1 bg-gradient-to-r from-green-400 to-teal-500 cursor-grab active:cursor-grabbing" onMouseDown={onDragStart} />
              <div className="flex items-center justify-between px-3 pt-2 cursor-grab active:cursor-grabbing" onMouseDown={onDragStart}>
                <div>
                  <p className="text-green-400 text-[10px] font-semibold uppercase tracking-wider">Group Call</p>
                  <h4 className="text-white font-semibold text-sm">{groupCallInfo.groupName || 'Group Call'}</h4>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-gray-400 text-xs font-mono">{formatDuration(callDuration)}</span>
                  <button onClick={() => setCallPopupMode('mini')} className="w-5 h-5 rounded-full bg-yellow-500 hover:bg-yellow-400 flex items-center justify-center text-[9px] text-yellow-900 font-bold" title="Minimize">−</button>
                  <button onClick={() => setCallPopupMode('max')} className="w-5 h-5 rounded-full bg-green-500 hover:bg-green-400 flex items-center justify-center text-[9px] text-green-900 font-bold" title="Maximize">⤢</button>
                </div>
              </div>
              <div className="px-3 py-2">
                <div className="flex flex-wrap gap-1.5">
                  <div className="flex items-center gap-1.5 bg-gray-800 rounded-full pl-1 pr-2.5 py-0.5">
                    <div className="w-5 h-5 bg-gradient-to-br from-blue-500 to-purple-600 rounded-full flex items-center justify-center text-white text-[9px] font-bold">{me?.username?.[0]?.toUpperCase()}</div>
                    <span className="text-white text-[11px]">You</span>
                  </div>
                  {Object.entries(groupCallParticipants).filter(([uid]) => String(uid) !== String(me?.id)).map(([uid, info]) => (
                    <div key={uid} className="flex items-center gap-1.5 bg-gray-800 rounded-full pl-1 pr-2.5 py-0.5">
                      <div className={`w-5 h-5 rounded-full flex items-center justify-center text-white text-[9px] font-bold ${info.status === 'connected' ? 'bg-gradient-to-br from-green-400 to-teal-500' : 'bg-gray-600'}`}>{info.username?.[0]?.toUpperCase()}</div>
                      <span className="text-white text-[11px]">{info.username}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="px-3 pb-3 flex items-center justify-center gap-2">
                <button onClick={toggleMute} className={`w-9 h-9 rounded-full flex items-center justify-center transition ${isMuted ? 'bg-white text-gray-900' : 'bg-gray-700 hover:bg-gray-600 text-white'}`}>
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    {isMuted
                      ? <><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2" /></>
                      : <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />}
                  </svg>
                </button>
                <button onClick={leaveGroupCall} className="w-9 h-9 rounded-full bg-red-500 hover:bg-red-600 text-white flex items-center justify-center">
                  <svg className="w-4 h-4 rotate-[135deg]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                  </svg>
                </button>
              </div>
            </div>
          )}

          {/* Maximized */}
          {callPopupMode === 'max' && (
            <div className="h-full flex flex-col bg-gradient-to-b from-gray-900 to-gray-800">
              <div className="flex items-center justify-between px-6 pt-6">
                <div>
                  <p className="text-green-400 text-sm font-semibold uppercase tracking-wider">Group Call</p>
                  <h2 className="text-white text-2xl font-bold">{groupCallInfo.groupName || 'Group Call'}</h2>
                  <p className="text-gray-400 text-sm mt-1">{formatDuration(callDuration)}</p>
                </div>
                <div className="flex gap-2">
                  <button onClick={() => setCallPopupMode('mini')} className="w-7 h-7 rounded-full bg-yellow-500 hover:bg-yellow-400 flex items-center justify-center text-sm text-yellow-900 font-bold">−</button>
                  <button onClick={() => setCallPopupMode('normal')} className="w-7 h-7 rounded-full bg-green-500 hover:bg-green-400 flex items-center justify-center text-sm text-green-900 font-bold">⤡</button>
                </div>
              </div>
              <div className="flex-1 flex items-center justify-center px-8">
                <div className="flex flex-wrap justify-center gap-6 max-w-2xl">
                  <div className="flex flex-col items-center gap-2">
                    <div className="w-20 h-20 bg-gradient-to-br from-blue-500 to-purple-600 rounded-full flex items-center justify-center text-white text-2xl font-bold">{me?.username?.[0]?.toUpperCase()}</div>
                    <span className="text-white text-sm font-medium">You</span>
                  </div>
                  {Object.entries(groupCallParticipants).filter(([uid]) => String(uid) !== String(me?.id)).map(([uid, info]) => (
                    <div key={uid} className="flex flex-col items-center gap-2">
                      <div className={`w-20 h-20 rounded-full flex items-center justify-center text-white text-2xl font-bold ${info.status === 'connected' ? 'bg-gradient-to-br from-green-400 to-teal-500' : 'bg-gray-600'}`}>{info.username?.[0]?.toUpperCase()}</div>
                      <span className="text-white text-sm font-medium">{info.username}</span>
                      <span className={`text-xs ${info.status === 'connected' ? 'text-green-400' : 'text-gray-500'}`}>{info.status === 'connected' ? 'Connected' : 'Ringing...'}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="flex justify-center gap-6 pb-12">
                <button onClick={toggleMute} className={`w-14 h-14 rounded-full flex items-center justify-center transition ${isMuted ? 'bg-white text-gray-900' : 'bg-gray-600 hover:bg-gray-500 text-white'}`}>
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    {isMuted
                      ? <><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2" /></>
                      : <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />}
                  </svg>
                </button>
                <button onClick={leaveGroupCall} className="w-16 h-16 rounded-full bg-red-500 hover:bg-red-600 text-white flex items-center justify-center shadow-lg shadow-red-500/30">
                  <svg className="w-8 h-8 rotate-[135deg]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                  </svg>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ─── Toast Notification ───────────────────────────────────────── */}
      {toast && (
        <div
          key={toast.key}
          onClick={() => {
            if (toast.kind === 'user') {
              const u = users.find((x) => x.id === toast.id);
              if (u) {
                setTab('users');
                setActive({ kind: 'user', id: u.id, name: u.username });
              }
            } else {
              const g = groups.find((x) => x.id === toast.id);
              if (g) {
                setTab('groups');
                setActive({ kind: 'group', id: g.id, name: g.name });
              }
            }
            setToast(null);
          }}
          className="fixed top-4 right-4 md:top-6 md:right-6 z-50 w-[calc(100%-2rem)] md:w-80 bg-white rounded-2xl shadow-2xl border border-gray-200 overflow-hidden cursor-pointer hover:shadow-2xl transition"
        >
          <div className="h-1 bg-gradient-to-r from-blue-500 to-purple-600" />
          <div className="p-4 flex items-start gap-3">
            <div
              className={`w-10 h-10 rounded-full flex items-center justify-center text-white font-semibold flex-shrink-0 ${
                toast.kind === 'user'
                  ? 'bg-gradient-to-br from-purple-400 to-pink-500'
                  : 'bg-gradient-to-br from-green-400 to-teal-500'
              }`}
            >
              {toast.title?.[0]?.toUpperCase() || '?'}
            </div>
            <div className="min-w-0 flex-1">
              <div className="font-semibold text-gray-800 text-sm truncate">
                {toast.title}
              </div>
              <div className="text-xs text-gray-600 truncate mt-0.5">
                {toast.body}
              </div>
            </div>
            <button
              onClick={(e) => {
                e.stopPropagation();
                setToast(null);
              }}
              className="text-gray-400 hover:text-gray-600 text-lg leading-none"
            >
              ×
            </button>
          </div>
        </div>
      )}

      {/* ─── Create Group Modal ───────────────────────────────────────── */}
      {showCreateGroup && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md max-h-[85vh] flex flex-col">
            <div className="px-6 py-4 border-b border-gray-200">
              <h3 className="font-semibold text-gray-800">Create New Group</h3>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              <input
                type="text"
                placeholder="Group name"
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:border-blue-500 focus:outline-none text-gray-800"
              />
              <textarea
                placeholder="Description (optional)"
                value={newGroupDesc}
                onChange={(e) => setNewGroupDesc(e.target.value)}
                rows={2}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:border-blue-500 focus:outline-none text-gray-800 resize-none"
              />
              <div>
                <p className="text-xs font-semibold text-gray-500 uppercase mb-2">
                  Select members
                </p>
                <div className="space-y-1 max-h-60 overflow-y-auto">
                  {users.map((u) => {
                    const checked = newGroupMembers.includes(u.id);
                    return (
                      <label
                        key={u.id}
                        className="flex items-center gap-3 p-2 hover:bg-gray-50 rounded-lg cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            setNewGroupMembers((prev) =>
                              e.target.checked
                                ? [...prev, u.id]
                                : prev.filter((id) => id !== u.id)
                            );
                          }}
                        />
                        <div className="w-8 h-8 bg-gradient-to-br from-purple-400 to-pink-500 rounded-full flex items-center justify-center text-white text-xs font-semibold">
                          {u.username[0]?.toUpperCase()}
                        </div>
                        <span className="text-sm text-gray-800">{u.username}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>
            <div className="px-6 py-4 border-t border-gray-200 flex gap-2 justify-end">
              <button
                onClick={() => {
                  setShowCreateGroup(false);
                  setNewGroupName('');
                  setNewGroupDesc('');
                  setNewGroupMembers([]);
                }}
                className="px-4 py-2 text-sm text-gray-700 hover:bg-gray-100 rounded-lg"
              >
                Cancel
              </button>
              <button
                onClick={createGroup}
                disabled={!newGroupName.trim() || creatingGroup}
                className="px-4 py-2 text-sm text-white bg-gradient-to-r from-green-500 to-teal-600 rounded-lg disabled:opacity-50"
              >
                {creatingGroup ? 'Creating...' : 'Create'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
