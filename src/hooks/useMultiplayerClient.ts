import { useCallback, useEffect, useRef, useState } from 'react';
import type { AuctionMode, AuctionSetId, TeamId } from '../types';
import type {
  ClientToServerMessage,
  RoomSnapshot,
  ServerToClientMessage,
} from '../shared/multiplayerTypes';
import { auctionAudio } from '../utils/audio';
import { serverApiUrl, serverWebSocketUrl } from '../utils/serverUrl';

const SESSION_KEY = 'ipl_auction_mp_session_v1';

interface StoredSession {
  roomCode: string;
  participantId: string;
  reconnectToken: string;
  name: string;
}

function loadSession(): StoredSession | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed.roomCode === 'string' &&
      typeof parsed.reconnectToken === 'string' &&
      typeof parsed.participantId === 'string'
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function saveSession(session: StoredSession | null) {
  try {
    if (!session) sessionStorage.removeItem(SESSION_KEY);
    else sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // ignore storage limits
  }
}

export function extractRoomCode(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const match = trimmed.match(/[?&]room=([A-Za-z0-9]{4,8})/);
  if (match) return match[1].toUpperCase();
  return trimmed.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
}

function playSoundEvent(
  sound: Extract<ServerToClientMessage, { type: 'SOUND' }>['sound'],
  winnerTeamId: TeamId | undefined,
  myTeamId: TeamId | undefined
) {
  switch (sound) {
    case 'BID_USER':
      auctionAudio.playBid(winnerTeamId === myTeamId);
      break;
    case 'BID_OTHER':
      auctionAudio.playBid(false);
      break;
    case 'TICK':
      auctionAudio.playTick(false);
      break;
    case 'TICK_URGENT':
      auctionAudio.playTick(true);
      break;
    case 'SOLD_WIN':
      auctionAudio.playSold(Boolean(myTeamId && winnerTeamId === myTeamId));
      break;
    case 'SOLD_OTHER':
      auctionAudio.playSold(false);
      break;
    case 'UNSOLD':
      auctionAudio.playUnsold();
      break;
    case 'RTM':
      auctionAudio.playRtm();
      break;
  }
}

export function useMultiplayerClient() {
  const [connected, setConnected] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [snapshot, setSnapshot] = useState<RoomSnapshot | null>(null);
  const [participantId, setParticipantId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const pendingSendRef = useRef<ClientToServerMessage[]>([]);
  const participantIdRef = useRef<string | null>(null);
  const reconnectTokenRef = useRef<string | null>(null);
  const roomCodeRef = useRef<string | null>(null);
  const snapshotRef = useRef<RoomSnapshot | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const fallbackTimerRef = useRef<number | null>(null);
  const lastSoundTimeRef = useRef<number>(Date.now());
  const transportRef = useRef<'ws' | 'http'>('ws');
  const manualLeaveRef = useRef<boolean>(false);

  participantIdRef.current = participantId;
  snapshotRef.current = snapshot;

  const clearError = useCallback(() => setError(null), []);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const startHttpPolling = useCallback(() => {
    stopPolling();
    transportRef.current = 'http';
    pollTimerRef.current = window.setInterval(async () => {
      const code = roomCodeRef.current;
      const pid = participantIdRef.current;
      const token = reconnectTokenRef.current;
      if (!code || !pid || !token || manualLeaveRef.current) return;
      try {
        const resp = await fetch(
          serverApiUrl(
            `/api/rooms/${encodeURIComponent(code)}/state?since=${lastSoundTimeRef.current}`
          ),
          {
            headers: {
              'x-participant-id': pid,
              'x-reconnect-token': token,
            },
          }
        );
        if (resp.status === 401 || resp.status === 404) {
          stopPolling();
          setConnected(false);
          return;
        }
        if (!resp.ok) return;
        const data = (await resp.json()) as {
          snapshot: RoomSnapshot;
          sounds?: Array<{
            sound: Extract<ServerToClientMessage, { type: 'SOUND' }>['sound'];
            winnerTeamId?: TeamId;
            at: number;
          }>;
          serverTime?: number;
        };
        setConnected(true);
        setSnapshot(data.snapshot);
        if (Array.isArray(data.sounds) && data.sounds.length > 0) {
          const myTeamId = data.snapshot.participants.find((p) => p.id === pid)?.teamId;
          for (const s of data.sounds) {
            if (s.at > lastSoundTimeRef.current) {
              playSoundEvent(s.sound, s.winnerTeamId, myTeamId);
              lastSoundTimeRef.current = s.at;
            }
          }
        } else if (data.serverTime && data.serverTime > lastSoundTimeRef.current) {
          lastSoundTimeRef.current = data.serverTime;
        }
      } catch {
        setConnected(false);
      }
    }, 800);
  }, [stopPolling]);

  const applyJoinedSession = useCallback(
    (data: {
      roomCode: string;
      participantId: string;
      reconnectToken: string;
      snapshot: RoomSnapshot;
    }) => {
      roomCodeRef.current = data.roomCode;
      participantIdRef.current = data.participantId;
      reconnectTokenRef.current = data.reconnectToken;
      setParticipantId(data.participantId);
      setSnapshot(data.snapshot);
      setError(null);
      setConnecting(false);
      setConnected(true);
      const myInfo = data.snapshot.participants.find((p) => p.id === data.participantId);
      saveSession({
        roomCode: data.roomCode,
        participantId: data.participantId,
        reconnectToken: data.reconnectToken,
        name: myInfo?.name ?? 'Friend',
      });
    },
    []
  );

  const sendHttpAction = useCallback(async (msg: ClientToServerMessage) => {
    try {
      if (msg.type === 'CREATE_ROOM') {
        setConnecting(true);
        const resp = await fetch(serverApiUrl('/api/rooms'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: msg.name, teamId: msg.teamId, mode: msg.mode }),
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) {
          setError(data.error || 'Could not create room. Please try again.');
          setConnecting(false);
          return;
        }
        applyJoinedSession(data);
        startHttpPolling();
        return;
      }

      if (msg.type === 'JOIN_ROOM') {
        setConnecting(true);
        const code = extractRoomCode(msg.code);
        const resp = await fetch(serverApiUrl(`/api/rooms/${encodeURIComponent(code)}/join`), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: msg.name,
            preferredTeamId: msg.preferredTeamId,
            reconnectToken: msg.reconnectToken,
          }),
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) {
          setError(
            data.error || `Room "${code}" not found. Check the invite code and try again.`
          );
          setConnecting(false);
          return;
        }
        applyJoinedSession(data);
        startHttpPolling();
        return;
      }

      const code = roomCodeRef.current;
      const pid = participantIdRef.current;
      const token = reconnectTokenRef.current;
      if (!code || !pid || !token) {
        setError('Not connected to an auction room.');
        return;
      }
      const resp = await fetch(serverApiUrl(`/api/rooms/${encodeURIComponent(code)}/action`), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-participant-id': pid,
          'x-reconnect-token': token,
        },
        body: JSON.stringify({ action: msg }),
      });
      const data = await resp.json().catch(() => ({}));
      if (data.left) {
        stopPolling();
        saveSession(null);
        roomCodeRef.current = null;
        reconnectTokenRef.current = null;
        setSnapshot(null);
        setParticipantId(null);
        return;
      }
      if (!resp.ok) {
        if (data.error) setError(data.error);
        if (data.snapshot) setSnapshot(data.snapshot);
        return;
      }
      if (data.snapshot) setSnapshot(data.snapshot);
    } catch {
      setConnecting(false);
      setError('Network error connecting to the auction server. Please refresh and try again.');
    }
  }, [applyJoinedSession, startHttpPolling, stopPolling]);

  const flushQueueOverHttp = useCallback(async () => {
    const queued = [...pendingSendRef.current];
    pendingSendRef.current = [];
    for (const m of queued) {
      await sendHttpAction(m);
    }
  }, [sendHttpAction]);

  const handleServerMessage = useCallback(
    (msg: ServerToClientMessage) => {
      if (msg.type === 'JOINED') {
        transportRef.current = 'ws';
        stopPolling();
        applyJoinedSession(msg);
        return;
      }

      if (msg.type === 'STATE') {
        setSnapshot(msg.snapshot);
        return;
      }

      if (msg.type === 'CHAT_MESSAGE') {
        setSnapshot((prev) => {
          if (!prev) return prev;
          if (prev.chat.some((c) => c.id === msg.message.id)) return prev;
          return { ...prev, chat: [...prev.chat.slice(-59), msg.message] };
        });
        return;
      }

      if (msg.type === 'SOUND') {
        const myTeamId = snapshotRef.current?.participants.find(
          (p) => p.id === participantIdRef.current
        )?.teamId;
        playSoundEvent(msg.sound, msg.winnerTeamId, myTeamId);
        return;
      }

      if (msg.type === 'ERROR') {
        setConnecting(false);
        setError(msg.message);
        return;
      }

      if (msg.type === 'LEFT') {
        stopPolling();
        saveSession(null);
        roomCodeRef.current = null;
        reconnectTokenRef.current = null;
        setSnapshot(null);
        setParticipantId(null);
      }
    },
    [applyJoinedSession, stopPolling]
  );

  const ensureSocket = useCallback((): WebSocket | null => {
    if (transportRef.current === 'http') return null;
    const existing = wsRef.current;
    if (
      existing &&
      (existing.readyState === WebSocket.OPEN || existing.readyState === WebSocket.CONNECTING)
    ) {
      return existing;
    }

    setConnecting(true);
    manualLeaveRef.current = false;

    let ws: WebSocket;
    try {
      ws = new WebSocket(serverWebSocketUrl());
    } catch {
      transportRef.current = 'http';
      setConnecting(false);
      void flushQueueOverHttp();
      return null;
    }
    wsRef.current = ws;

    if (fallbackTimerRef.current) window.clearTimeout(fallbackTimerRef.current);
    fallbackTimerRef.current = window.setTimeout(() => {
      if (ws.readyState !== WebSocket.OPEN) {
        transportRef.current = 'http';
        try {
          ws.close();
        } catch {
          // ignore
        }
        wsRef.current = null;
        if (pendingSendRef.current.length > 0) {
          void flushQueueOverHttp();
        } else if (roomCodeRef.current && participantIdRef.current && reconnectTokenRef.current) {
          startHttpPolling();
        } else {
          setConnecting(false);
        }
      }
    }, 3000);

    ws.onopen = () => {
      if (fallbackTimerRef.current) {
        window.clearTimeout(fallbackTimerRef.current);
        fallbackTimerRef.current = null;
      }
      transportRef.current = 'ws';
      stopPolling();
      setConnected(true);
      setConnecting(false);
      while (pendingSendRef.current.length > 0 && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(pendingSendRef.current.shift()!));
      }
    };

    ws.onmessage = (event) => {
      try {
        const parsed: ServerToClientMessage = JSON.parse(String(event.data));
        handleServerMessage(parsed);
      } catch {
        // ignore malformed frames
      }
    };

    ws.onclose = () => {
      if (fallbackTimerRef.current) {
        window.clearTimeout(fallbackTimerRef.current);
        fallbackTimerRef.current = null;
      }
      if (wsRef.current === ws) wsRef.current = null;
      if (manualLeaveRef.current) {
        setConnected(false);
        setConnecting(false);
        return;
      }
      if (transportRef.current === 'http') return;
      setConnected(false);
      setConnecting(false);

      if (loadSession() && snapshotRef.current) {
        // Seamlessly fall back to HTTP polling so the live room never freezes
        startHttpPolling();
        if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = window.setTimeout(() => {
          const saved = loadSession();
          if (!saved || manualLeaveRef.current) return;
          transportRef.current = 'ws';
          const sock = ensureSocket();
          if (!sock) return;
          const joinMsg: ClientToServerMessage = {
            type: 'JOIN_ROOM',
            code: saved.roomCode,
            name: saved.name,
            reconnectToken: saved.reconnectToken,
          };
          if (sock.readyState === WebSocket.OPEN) sock.send(JSON.stringify(joinMsg));
          else pendingSendRef.current.push(joinMsg);
        }, 2500);
      }
    };

    ws.onerror = () => {
      if (fallbackTimerRef.current) {
        window.clearTimeout(fallbackTimerRef.current);
        fallbackTimerRef.current = null;
      }
      transportRef.current = 'http';
      if (wsRef.current === ws) wsRef.current = null;
      if (pendingSendRef.current.length > 0) {
        void flushQueueOverHttp();
      } else if (roomCodeRef.current && participantIdRef.current && reconnectTokenRef.current) {
        startHttpPolling();
      } else {
        setConnecting(false);
      }
    };

    return ws;
  }, [flushQueueOverHttp, handleServerMessage, startHttpPolling, stopPolling]);

  const send = useCallback(
    (msg: ClientToServerMessage) => {
      if (transportRef.current === 'http') {
        void sendHttpAction(msg);
        return;
      }
      const ws = ensureSocket();
      if (!ws) {
        void sendHttpAction(msg);
        return;
      }
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
      else pendingSendRef.current.push(msg);
    },
    [ensureSocket, sendHttpAction]
  );

  useEffect(() => {
    if (!connected || transportRef.current !== 'ws') return;
    const pingTimer = window.setInterval(() => {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'PING' }));
      }
    }, 25000);
    return () => window.clearInterval(pingTimer);
  }, [connected]);

  useEffect(() => {
    return () => {
      manualLeaveRef.current = true;
      stopPolling();
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      if (fallbackTimerRef.current) window.clearTimeout(fallbackTimerRef.current);
      if (wsRef.current) wsRef.current.close();
    };
  }, [stopPolling]);

  const createRoom = useCallback(
    (name: string, teamId: TeamId, mode: AuctionMode) => {
      setError(null);
      manualLeaveRef.current = false;
      send({ type: 'CREATE_ROOM', name, teamId, mode });
    },
    [send]
  );

  const joinRoom = useCallback(
    (code: string, name: string, preferredTeamId?: TeamId) => {
      setError(null);
      manualLeaveRef.current = false;
      const saved = loadSession();
      const normalized = extractRoomCode(code);
      if (normalized.length < 4) {
        setError('Enter the 6-character invite code shared by your friend.');
        return;
      }
      send({
        type: 'JOIN_ROOM',
        code: normalized,
        name,
        preferredTeamId,
        reconnectToken: saved && saved.roomCode === normalized ? saved.reconnectToken : undefined,
      });
    },
    [send]
  );

  const leaveRoom = useCallback(() => {
    manualLeaveRef.current = true;
    stopPolling();
    if (transportRef.current === 'http' && roomCodeRef.current) {
      void sendHttpAction({ type: 'LEAVE_ROOM' });
    } else if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'LEAVE_ROOM' }));
    }
    saveSession(null);
    roomCodeRef.current = null;
    reconnectTokenRef.current = null;
    setSnapshot(null);
    setParticipantId(null);
    setError(null);
    setConnected(false);
    setConnecting(false);
  }, [sendHttpAction, stopPolling]);

  const selectTeam = useCallback((teamId: TeamId) => send({ type: 'SELECT_TEAM', teamId }), [send]);
  const setOptions = useCallback(
    (opts: { mode?: AuctionMode; speed?: 1 | 2 | 3; enabledSlots?: AuctionSetId[] }) =>
      send({ type: 'SET_OPTIONS', ...opts }),
    [send]
  );
  const jumpToSlot = useCallback(
    (setId: AuctionSetId) => send({ type: 'JUMP_TO_SLOT', setId }),
    [send]
  );
  const startAuction = useCallback(() => send({ type: 'START_AUCTION' }), [send]);
  const bid = useCallback((jumpAddCr = 0) => send({ type: 'BID', jumpAddCr }), [send]);
  const passLot = useCallback(() => send({ type: 'PASS_LOT' }), [send]);
  const rtmDecision = useCallback((useRtm: boolean) => send({ type: 'RTM_DECISION', useRtm }), [send]);
  const rtmCounter = useCallback((finalBidCr: number) => send({ type: 'RTM_COUNTER', finalBidCr }), [send]);
  const rtmConfirm = useCallback((match: boolean) => send({ type: 'RTM_CONFIRM', match }), [send]);
  const nextLot = useCallback(() => send({ type: 'NEXT_LOT' }), [send]);
  const pauseToggle = useCallback((paused: boolean) => send({ type: 'PAUSE_TOGGLE', paused }), [send]);
  const runUnsoldRound = useCallback(() => send({ type: 'RUN_UNSOLD_ROUND' }), [send]);
  const finishAuction = useCallback(() => send({ type: 'FINISH_AUCTION' }), [send]);
  const restartAuction = useCallback(() => send({ type: 'RESTART_AUCTION' }), [send]);
  const returnToLobby = useCallback(() => send({ type: 'RETURN_TO_LOBBY' }), [send]);
  const sendChat = useCallback((text: string) => send({ type: 'CHAT', text }), [send]);

  const myParticipant = snapshot?.participants.find((p) => p.id === participantId) ?? null;

  return {
    connected,
    connecting,
    snapshot,
    participantId,
    myParticipant,
    error,
    clearError,
    createRoom,
    joinRoom,
    leaveRoom,
    selectTeam,
    setOptions,
    jumpToSlot,
    startAuction,
    bid,
    passLot,
    rtmDecision,
    rtmCounter,
    rtmConfirm,
    nextLot,
    pauseToggle,
    runUnsoldRound,
    finishAuction,
    restartAuction,
    returnToLobby,
    sendChat,
  };
}
