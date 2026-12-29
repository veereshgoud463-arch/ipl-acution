import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { WebSocketServer, WebSocket } from 'ws';
import {
  AUCTION_SETS,
  AuctionMode,
  AuctionSetId,
  BidEvent,
  LotPhase,
  PendingRtmState,
  Player,
  TeamId,
  TeamState,
} from './src/types.ts';
import type {
  AuctionSlotSummary,
  ChatMessage,
  ClientToServerMessage,
  RoomParticipant,
  RoomSnapshot,
  RoomStatus,
  ServerToClientMessage,
  SlotPlayerPreview,
} from './src/shared/multiplayerTypes.ts';
import { PLAYERS } from './src/data/players.ts';
import { TEAMS, TEAM_MAP } from './src/data/teams.ts';
import {
  buildInitialTeams,
  canTeamBid,
  formatCr,
  getNextBidAmount,
  roundCr,
} from './src/engine/auctionEngine.ts';

const PORT = Number(process.env.PORT || 3000);
const MIN_PLAYERS_TO_START = 2;
const LOT_TIMER_DURATION_MS = 7500;
const SOLD_DISPLAY_MS = 2100;
const MAX_ROOMS = 250;
const ROOM_TTL_MS = 1000 * 60 * 60 * 3;
const HTTP_PRESENCE_TIMEOUT_MS = 15000;
const ROOM_STORE_PATH = '/tmp/ipl_auction_rooms_v1.json';
const VALID_TEAM_IDS = new Set<TeamId>(TEAMS.map((t) => t.id));
const ALL_SET_IDS: AuctionSetId[] = AUCTION_SETS.map((s) => s.id);
const VALID_SET_IDS = new Set<AuctionSetId>(ALL_SET_IDS);
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

// Allowlisted player-name lookup (prevents SSRF on /api/player-photo)
const PLAYER_NAME_ALLOWLIST = new Map<string, string>();
for (const p of PLAYERS) {
  PLAYER_NAME_ALLOWLIST.set(p.name.trim().toLowerCase(), p.name.trim());
}

const ALLOWED_PHOTO_HOSTS = new Set<string>([
  'upload.wikimedia.org',
  'thumb.wikimedia.org',
]);

// Cache resolved Wikipedia image URLs (null = confirmed miss)
const photoUrlCache = new Map<string, { url: string | null; expiresAt: number }>();
const PHOTO_CACHE_TTL_MS = 1000 * 60 * 60 * 24;
const PHOTO_MISS_TTL_MS = 1000 * 60 * 30;
const CRICKET_KEYWORDS_RE = /\b(cricket|cricketer|ipl|indian premier league|batsman|batter|bowler|all-rounder|allrounder|wicket-?keeper|t20|odi|test match)\b/i;

interface InternalParticipant extends RoomParticipant {
  token: string;
  socket: WebSocket | null;
  lastSeenAt: number;
}

interface AuctionRoom {
  code: string;
  createdAt: number;
  lastActivityAt: number;
  status: RoomStatus;
  mode: AuctionMode;
  speed: 1 | 2 | 3;
  hostId: string;
  enabledSlots: AuctionSetId[];
  participants: Map<string, InternalParticipant>;
  teams: TeamState[];
  queue: Player[];
  lotIndex: number;
  unsoldPlayers: Player[];
  isUnsoldRound: boolean;
  phase: LotPhase;
  currentBidCr: number;
  hasBids: boolean;
  highestBidderId: TeamId | null;
  auctioneerCall: string;
  timerRemainingMs: number;
  pendingRtm: PendingRtmState | null;
  bidLog: BidEvent[];
  chat: ChatMessage[];
  gavelAnimKey: number;
  bidFlashKey: number;
  soldAdvanceDelayMs: number;
  lastTickSecond: number;
  eventCounter: number;
  pendingSounds: Array<{ sound: Extract<ServerToClientMessage, { type: 'SOUND' }>['sound']; winnerTeamId?: TeamId; at: number }>;
}

interface SocketMeta {
  roomCode: string | null;
  participantId: string | null;
  actionTimestamps: number[];
}

const rooms = new Map<string, AuctionRoom>();
const socketMetaMap = new WeakMap<WebSocket, SocketMeta>();
const httpRateMap = new Map<string, number[]>();

let saveTimer: NodeJS.Timeout | null = null;

function sanitizeText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function normalizeRoomCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
}

function generateRoomCode(): string {
  for (let attempt = 0; attempt < 20; attempt++) {
    const bytes = crypto.randomBytes(6);
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
    }
    if (!rooms.has(code)) return code;
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

function generateId(prefix: string): string {
  return `${prefix}-${crypto.randomBytes(6).toString('hex')}`;
}

function isParticipantConnected(p: InternalParticipant, now = Date.now()): boolean {
  if (p.socket && p.socket.readyState === WebSocket.OPEN) return true;
  return p.connected && now - p.lastSeenAt < HTTP_PRESENCE_TIMEOUT_MS;
}

function isWsRateLimited(ws: WebSocket, limit = 24, windowMs = 4000): boolean {
  const meta = socketMetaMap.get(ws);
  if (!meta) return false;
  const now = Date.now();
  meta.actionTimestamps = meta.actionTimestamps.filter((ts) => now - ts < windowMs);
  if (meta.actionTimestamps.length >= limit) return true;
  meta.actionTimestamps.push(now);
  return false;
}

function isHttpRateLimited(key: string, limit = 30, windowMs = 4000): boolean {
  const now = Date.now();
  const list = (httpRateMap.get(key) ?? []).filter((ts) => now - ts < windowMs);
  if (list.length >= limit) {
    httpRateMap.set(key, list);
    return true;
  }
  list.push(now);
  httpRateMap.set(key, list);
  if (httpRateMap.size > 2000) {
    for (const [k, v] of httpRateMap.entries()) {
      if (v.length === 0 || now - v[v.length - 1] > windowMs) httpRateMap.delete(k);
    }
  }
  return false;
}

function sendTo(ws: WebSocket | null, payload: ServerToClientMessage): void {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  try {
    ws.send(JSON.stringify(payload));
  } catch {
    // ignore closed sockets
  }
}

function scheduleSaveRooms(): void {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      const now = Date.now();
      const serialized = Array.from(rooms.values())
        .filter((r) => now - r.lastActivityAt <= ROOM_TTL_MS)
        .map((r) => ({
          ...r,
          pendingSounds: [],
          participants: Array.from(r.participants.values()).map((p) => ({
            id: p.id,
            name: p.name,
            teamId: p.teamId,
            isHost: p.isHost,
            connected: p.connected,
            passedCurrentLot: p.passedCurrentLot,
            token: p.token,
            lastSeenAt: p.lastSeenAt,
          })),
        }));
      fs.writeFileSync(ROOM_STORE_PATH, JSON.stringify(serialized), 'utf8');
    } catch {
      // ignore disk write issues in ephemeral envs
    }
  }, 600);
}

function loadRoomsFromDisk(): void {
  try {
    if (!fs.existsSync(ROOM_STORE_PATH)) return;
    const raw = fs.readFileSync(ROOM_STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return;
    const now = Date.now();
    for (const item of parsed) {
      if (!item || typeof item.code !== 'string' || !Array.isArray(item.participants)) continue;
      if (now - (Number(item.lastActivityAt) || 0) > ROOM_TTL_MS) continue;
      const participants = new Map<string, InternalParticipant>();
      for (const p of item.participants) {
        if (!p || typeof p.id !== 'string' || typeof p.token !== 'string') continue;
        participants.set(p.id, {
          id: p.id,
          name: sanitizeText(p.name, 22) || 'Friend',
          teamId: VALID_TEAM_IDS.has(p.teamId) ? p.teamId : 'CSK',
          isHost: Boolean(p.isHost),
          connected: false,
          passedCurrentLot: Boolean(p.passedCurrentLot),
          token: p.token,
          socket: null,
          lastSeenAt: 0,
        });
      }
      if (participants.size === 0) continue;
      rooms.set(item.code, {
        ...item,
        participants,
        status: item.status === 'PLAYING' ? 'PAUSED' : item.status,
        pendingSounds: [],
      });
    }
  } catch {
    // ignore corrupt snapshot
  }
}

function getParticipantByTeam(room: AuctionRoom, teamId: TeamId): InternalParticipant | undefined {
  for (const p of room.participants.values()) {
    if (p.teamId === teamId) return p;
  }
  return undefined;
}

function findAvailableTeamId(room: AuctionRoom, preferred?: TeamId): TeamId | null {
  if (preferred && VALID_TEAM_IDS.has(preferred) && !getParticipantByTeam(room, preferred)) {
    return preferred;
  }
  for (const t of TEAMS) {
    if (!getParticipantByTeam(room, t.id)) return t.id;
  }
  return null;
}

function buildActiveAuctionOrder(
  mode: AuctionMode,
  participatingTeamIds: Set<TeamId>,
  enabledSlots: AuctionSetId[]
): Player[] {
  const enabledSet = new Set(enabledSlots);
  const eligible =
    mode === 'OPEN_MEGA'
      ? PLAYERS
      : PLAYERS.filter((p) => !p.retainedBy || !participatingTeamIds.has(p.retainedBy));

  const grouped: Player[] = [];
  for (const setId of ALL_SET_IDS) {
    if (!enabledSet.has(setId)) continue;
    const inSet = eligible.filter((p) => p.setId === setId);
    const shuffled = [...inSet].sort((a, b) => {
      if (setId === 'M1' || setId === 'M2') {
        return b.rating - a.rating + (Math.random() * 6 - 3);
      }
      return b.marketValueCr - a.marketValueCr + (Math.random() * 7 - 3.5);
    });
    grouped.push(...shuffled);
  }
  return grouped;
}

function buildSlotSummaries(room: AuctionRoom): AuctionSlotSummary[] {
  const soldLookup = new Map<string, { teamId: TeamId; priceCr: number; retained: boolean }>();
  for (const t of room.teams) {
    for (const entry of t.squad) {
      soldLookup.set(entry.player.id, {
        teamId: t.id,
        priceCr: entry.priceCr,
        retained: entry.acquiredVia === 'RETAINED',
      });
    }
  }
  const unsoldIds = new Set(room.unsoldPlayers.map((p) => p.id));
  const currentId = room.queue[room.lotIndex]?.id ?? null;
  const activeParticipantTeams = new Set(Array.from(room.participants.values()).map((p) => p.teamId));
  const enabledSet = new Set(room.enabledSlots);

  return AUCTION_SETS.map((meta) => {
    const inSet = PLAYERS.filter((p) => p.setId === meta.id);
    const players: SlotPlayerPreview[] = [];
    let remainingCount = 0;
    let soldCount = 0;
    let unsoldCount = 0;

    for (const p of inSet) {
      const soldInfo = soldLookup.get(p.id);
      let status: SlotPlayerPreview['status'] = 'PENDING';
      if (soldInfo && soldInfo.retained && (room.status === 'LOBBY' ? room.mode === 'CLASSIC_RETENTIONS' : true)) {
        status = 'RETAINED';
      } else if (
        room.status === 'LOBBY' &&
        room.mode === 'CLASSIC_RETENTIONS' &&
        p.retainedBy &&
        activeParticipantTeams.has(p.retainedBy)
      ) {
        status = 'RETAINED';
      } else if (soldInfo) {
        status = 'SOLD';
        soldCount += 1;
      } else if (unsoldIds.has(p.id)) {
        status = 'UNSOLD';
        unsoldCount += 1;
      } else if (currentId === p.id && (room.status === 'PLAYING' || room.status === 'PAUSED')) {
        status = 'LIVE';
        remainingCount += 1;
      } else {
        status = 'PENDING';
        remainingCount += 1;
      }

      players.push({
        id: p.id,
        name: p.name,
        role: p.role,
        country: p.country,
        isOverseas: p.isOverseas,
        basePriceCr: p.basePriceCr,
        rating: p.rating,
        status,
        soldToTeamId: soldInfo?.teamId,
        soldPriceCr: soldInfo?.priceCr,
      });
    }

    return {
      setId: meta.id,
      title: meta.title,
      subtitle: meta.subtitle,
      enabled: enabledSet.has(meta.id),
      totalCount: players.filter((x) => x.status !== 'RETAINED').length,
      remainingCount,
      soldCount,
      unsoldCount,
      players,
    };
  });
}

function buildSnapshot(room: AuctionRoom, includeHostSlots: boolean): RoomSnapshot {
  const now = Date.now();
  const currentPlayer = room.queue[room.lotIndex] ?? null;
  return {
    code: room.code,
    status: room.status,
    mode: room.mode,
    speed: room.speed,
    hostId: room.hostId,
    enabledSlots: room.enabledSlots,
    slots: includeHostSlots ? buildSlotSummaries(room) : undefined,
    participants: Array.from(room.participants.values()).map((p) => ({
      id: p.id,
      name: p.name,
      teamId: p.teamId,
      isHost: p.isHost,
      connected: isParticipantConnected(p, now),
      passedCurrentLot: p.passedCurrentLot,
    })),
    teams: room.teams,
    currentPlayer,
    lotNumber: room.lotIndex + 1,
    totalLots: room.queue.length,
    upcomingPlayers: room.queue.slice(room.lotIndex + 1, room.lotIndex + 25),
    unsoldPlayers: room.unsoldPlayers,
    isUnsoldRound: room.isUnsoldRound,
    phase: room.phase,
    currentBidCr: room.currentBidCr,
    hasBids: room.hasBids,
    highestBidderId: room.highestBidderId,
    auctioneerCall: room.auctioneerCall,
    timerRemainingMs: room.timerRemainingMs,
    timerDurationMs: LOT_TIMER_DURATION_MS,
    pendingRtm: room.pendingRtm,
    bidLog: room.bidLog.slice(0, 60),
    chat: room.chat.slice(-60),
    gavelAnimKey: room.gavelAnimKey,
    bidFlashKey: room.bidFlashKey,
  };
}

function broadcast(room: AuctionRoom, msg: ServerToClientMessage): void {
  const serialized = JSON.stringify(msg);
  for (const p of room.participants.values()) {
    if (p.socket && p.socket.readyState === WebSocket.OPEN) {
      try {
        p.socket.send(serialized);
      } catch {
        // ignore
      }
    }
  }
}

/** Sends personalized snapshots so ONLY the host receives the private slot list */
function broadcastState(room: AuctionRoom, persist = false): void {
  room.lastActivityAt = Date.now();
  if (persist) scheduleSaveRooms();
  const hostSnapshot = buildSnapshot(room, true);
  const friendSnapshot = buildSnapshot(room, false);
  const hostPayload = JSON.stringify({ type: 'STATE', snapshot: hostSnapshot });
  const friendPayload = JSON.stringify({ type: 'STATE', snapshot: friendSnapshot });

  for (const p of room.participants.values()) {
    if (p.socket && p.socket.readyState === WebSocket.OPEN) {
      try {
        p.socket.send(p.isHost ? hostPayload : friendPayload);
      } catch {
        // ignore
      }
    }
  }
}

function broadcastSound(
  room: AuctionRoom,
  sound: Extract<ServerToClientMessage, { type: 'SOUND' }>['sound'],
  winnerTeamId?: TeamId
): void {
  room.pendingSounds.push({ sound, winnerTeamId, at: Date.now() });
  if (room.pendingSounds.length > 8) room.pendingSounds.shift();
  broadcast(room, { type: 'SOUND', sound, winnerTeamId });
}

function pushEvent(
  room: AuctionRoom,
  playerName: string,
  type: BidEvent['type'],
  message: string,
  teamId?: TeamId,
  amountCr?: number
): void {
  room.eventCounter += 1;
  room.bidLog.unshift({
    id: `ev-${room.eventCounter}`,
    lotNumber: room.lotIndex + 1,
    playerName,
    teamId,
    amountCr,
    type,
    message,
  });
  if (room.bidLog.length > 80) room.bidLog.length = 80;
}

function resetPassedFlags(room: AuctionRoom): void {
  for (const p of room.participants.values()) {
    p.passedCurrentLot = false;
  }
}

function setupLot(room: AuctionRoom, idx: number): void {
  room.lotIndex = idx;
  resetPassedFlags(room);
  const player = room.queue[idx];
  if (!player) {
    room.phase = 'BIDDING';
    room.pendingRtm = null;
    room.auctioneerCall = 'All scheduled lots finished';
    return;
  }
  room.phase = 'BIDDING';
  room.currentBidCr = player.basePriceCr;
  room.hasBids = false;
  room.highestBidderId = null;
  room.pendingRtm = null;
  room.timerRemainingMs = LOT_TIMER_DURATION_MS;
  room.lastTickSecond = 8;
  room.auctioneerCall = `Opening bid requested at ${formatCr(player.basePriceCr)}`;
  pushEvent(
    room,
    player.name,
    'OPEN',
    `Lot #${idx + 1} opened at base price ${formatCr(player.basePriceCr)}`,
    undefined,
    player.basePriceCr
  );
}

function finalizeSale(
  room: AuctionRoom,
  winnerId: TeamId,
  priceCr: number,
  player: Player,
  acquiredVia: 'AUCTION' | 'RTM',
  consumeRtmTeamId?: TeamId
): void {
  room.teams = room.teams.map((t) => {
    let nextRtm = t.rtmRemaining;
    if (consumeRtmTeamId && t.id === consumeRtmTeamId) {
      nextRtm = Math.max(0, nextRtm - 1);
    }
    if (t.id === winnerId) {
      return {
        ...t,
        purseCr: roundCr(Math.max(0, t.purseCr - priceCr)),
        rtmRemaining: nextRtm,
        squad: [...t.squad, { player, priceCr, acquiredVia, timestamp: Date.now() }],
      };
    }
    return nextRtm !== t.rtmRemaining ? { ...t, rtmRemaining: nextRtm } : t;
  });

  room.currentBidCr = priceCr;
  room.highestBidderId = winnerId;
  room.hasBids = true;
  room.pendingRtm = null;
  room.phase = 'SOLD';
  room.soldAdvanceDelayMs = SOLD_DISPLAY_MS;
  room.gavelAnimKey += 1;
  room.auctioneerCall =
    acquiredVia === 'RTM'
      ? `RETAINED via RTM by ${TEAM_MAP[winnerId].shortName} for ${formatCr(priceCr)}!`
      : `SOLD to ${TEAM_MAP[winnerId].shortName} for ${formatCr(priceCr)}!`;
  pushEvent(
    room,
    player.name,
    'SOLD',
    acquiredVia === 'RTM'
      ? `Matched via RTM by ${TEAM_MAP[winnerId].name} at ${formatCr(priceCr)}`
      : `Sold to ${TEAM_MAP[winnerId].name} at ${formatCr(priceCr)}`,
    winnerId,
    priceCr
  );
  broadcastSound(room, 'SOLD_WIN', winnerId);
  broadcastState(room, true);
}

function finalizeUnsold(room: AuctionRoom, player: Player): void {
  room.phase = 'UNSOLD';
  room.pendingRtm = null;
  room.soldAdvanceDelayMs = SOLD_DISPLAY_MS - 350;
  room.gavelAnimKey += 1;
  room.auctioneerCall = 'No bids from friends — UNSOLD';
  if (!room.unsoldPlayers.some((p) => p.id === player.id)) {
    room.unsoldPlayers.push(player);
  }
  pushEvent(room, player.name, 'UNSOLD', 'Passed unsold to accelerated round');
  broadcastSound(room, 'UNSOLD');
  broadcastState(room, true);
}

function closeBidding(room: AuctionRoom): void {
  const player = room.queue[room.lotIndex];
  if (!player) return;

  if (!room.hasBids || !room.highestBidderId) {
    finalizeUnsold(room, player);
    return;
  }

  const winnerId = room.highestBidderId;
  const bidAmountCr = room.currentBidCr;
  const rtmTeamId = player.prevTeam;

  if (rtmTeamId && rtmTeamId !== winnerId) {
    const rtmParticipant = getParticipantByTeam(room, rtmTeamId);
    const rtmTeam = room.teams.find((t) => t.id === rtmTeamId);
    if (
      rtmParticipant &&
      isParticipantConnected(rtmParticipant) &&
      rtmTeam &&
      rtmTeam.rtmRemaining > 0 &&
      canTeamBid(rtmTeam, player, bidAmountCr).allowed
    ) {
      room.pendingRtm = {
        rtmTeamId,
        winningTeamId: winnerId,
        originalBidCr: bidAmountCr,
        counterBidCr: bidAmountCr,
      };
      room.phase = 'RTM_OFFER';
      room.auctioneerCall = `${TEAM_MAP[rtmTeamId].shortName} (${rtmParticipant.name}) can play RTM!`;
      broadcastSound(room, 'RTM');
      broadcastState(room, true);
      return;
    }
  }

  finalizeSale(room, winnerId, bidAmountCr, player, 'AUCTION');
}

function reassignHostIfNeeded(room: AuctionRoom): void {
  const now = Date.now();
  const currentHost = room.participants.get(room.hostId);
  if (currentHost && isParticipantConnected(currentHost, now)) return;
  for (const p of room.participants.values()) {
    if (isParticipantConnected(p, now)) {
      if (currentHost) currentHost.isHost = false;
      p.isHost = true;
      room.hostId = p.id;
      break;
    }
  }
}

function detachSocket(ws: WebSocket): void {
  const meta = socketMetaMap.get(ws);
  if (!meta || !meta.roomCode || !meta.participantId) return;
  const room = rooms.get(meta.roomCode);
  if (!room) return;
  const participant = room.participants.get(meta.participantId);
  if (participant && participant.socket === ws) {
    participant.socket = null;
    participant.connected = false;
    participant.lastSeenAt = 0;
    reassignHostIfNeeded(room);
    broadcastState(room, true);
  }
}

function createRoomRecord(
  nameRaw: unknown,
  teamIdRaw: unknown,
  modeRaw: unknown,
  ws: WebSocket | null
): { ok: true; room: AuctionRoom; participant: InternalParticipant } | { ok: false; error: string } {
  if (rooms.size >= MAX_ROOMS) {
    return { ok: false, error: 'Server room capacity reached. Try again shortly.' };
  }
  const name = sanitizeText(nameRaw, 22) || 'Host';
  const teamId: TeamId = VALID_TEAM_IDS.has(teamIdRaw as TeamId) ? (teamIdRaw as TeamId) : 'CSK';
  const mode: AuctionMode = modeRaw === 'OPEN_MEGA' ? 'OPEN_MEGA' : 'CLASSIC_RETENTIONS';

  const code = generateRoomCode();
  const participantId = generateId('usr');
  const token = crypto.randomBytes(18).toString('hex');
  const now = Date.now();

  const room: AuctionRoom = {
    code,
    createdAt: now,
    lastActivityAt: now,
    status: 'LOBBY',
    mode,
    speed: 1,
    hostId: participantId,
    enabledSlots: [...ALL_SET_IDS],
    participants: new Map(),
    teams: buildInitialTeams(mode, PLAYERS),
    queue: [],
    lotIndex: 0,
    unsoldPlayers: [],
    isUnsoldRound: false,
    phase: 'BIDDING',
    currentBidCr: 0,
    hasBids: false,
    highestBidderId: null,
    auctioneerCall: 'Waiting for friends to join…',
    timerRemainingMs: LOT_TIMER_DURATION_MS,
    pendingRtm: null,
    bidLog: [],
    chat: [],
    gavelAnimKey: 0,
    bidFlashKey: 0,
    soldAdvanceDelayMs: SOLD_DISPLAY_MS,
    lastTickSecond: 8,
    eventCounter: 0,
    pendingSounds: [],
  };

  const participant: InternalParticipant = {
    id: participantId,
    name,
    teamId,
    isHost: true,
    connected: true,
    passedCurrentLot: false,
    token,
    socket: ws,
    lastSeenAt: now,
  };

  room.participants.set(participantId, participant);
  rooms.set(code, room);
  scheduleSaveRooms();
  return { ok: true, room, participant };
}

function joinRoomRecord(
  codeRaw: unknown,
  nameRaw: unknown,
  preferredTeamId: TeamId | undefined,
  reconnectToken: string | undefined,
  ws: WebSocket | null
): { ok: true; room: AuctionRoom; participant: InternalParticipant; reconnected: boolean } | { ok: false; error: string } {
  const code = normalizeRoomCode(codeRaw);
  const room = rooms.get(code);
  if (!room) {
    return {
      ok: false,
      error: code
        ? `Room "${code}" not found. Check the invite code and make sure your friend opened the same app link.`
        : 'Enter a valid invite code.',
    };
  }

  const now = Date.now();
  if (typeof reconnectToken === 'string' && reconnectToken.length >= 16) {
    for (const existing of room.participants.values()) {
      if (existing.token === reconnectToken) {
        if (ws) existing.socket = ws;
        existing.connected = true;
        existing.lastSeenAt = now;
        reassignHostIfNeeded(room);
        broadcastState(room, true);
        return { ok: true, room, participant: existing, reconnected: true };
      }
    }
  }

  if (room.status !== 'LOBBY') {
    return {
      ok: false,
      error: 'This auction has already started. Ask the host to return to the lobby.',
    };
  }

  const name = sanitizeText(nameRaw, 22) || 'Friend';
  const availableTeam = findAvailableTeamId(room, preferredTeamId);
  if (!availableTeam) {
    return { ok: false, error: 'All 10 franchises in this room are taken.' };
  }

  const participantId = generateId('usr');
  const token = crypto.randomBytes(18).toString('hex');
  const participant: InternalParticipant = {
    id: participantId,
    name,
    teamId: availableTeam,
    isHost: false,
    connected: true,
    passedCurrentLot: false,
    token,
    socket: ws,
    lastSeenAt: now,
  };
  room.participants.set(participantId, participant);

  const systemMsg: ChatMessage = {
    id: generateId('msg'),
    senderId: 'system',
    senderName: 'Auction Room',
    teamId: availableTeam,
    text: `${name} joined as ${TEAM_MAP[availableTeam].name}.`,
    timestamp: now,
  };
  room.chat.push(systemMsg);
  if (room.chat.length > 80) room.chat.shift();

  broadcastState(room, true);
  return { ok: true, room, participant, reconnected: false };
}

function startRoomAuction(room: AuctionRoom): string | null {
  const now = Date.now();
  const activeParticipants = Array.from(room.participants.values()).filter((p) =>
    isParticipantConnected(p, now)
  );
  if (activeParticipants.length < MIN_PLAYERS_TO_START) {
    return 'Insufficient people! Invite at least 1 more friend (minimum 2 players required to start).';
  }
  if (room.enabledSlots.length === 0) {
    return 'Select at least 1 auction slot before starting.';
  }

  const participatingTeamIds = new Set<TeamId>(activeParticipants.map((p) => p.teamId));
  room.teams = buildInitialTeams(room.mode, PLAYERS).filter((t) => participatingTeamIds.has(t.id));
  room.queue = buildActiveAuctionOrder(room.mode, participatingTeamIds, room.enabledSlots);
  room.unsoldPlayers = [];
  room.isUnsoldRound = false;
  room.bidLog = [];
  room.status = 'PLAYING';
  setupLot(room, 0);
  broadcastState(room, true);
  return null;
}

function executeRoomAction(
  room: AuctionRoom,
  participant: InternalParticipant,
  msg: ClientToServerMessage
): { error?: string; left?: boolean } {
  participant.connected = true;
  participant.lastSeenAt = Date.now();

  if (msg.type === 'LEAVE_ROOM') {
    room.participants.delete(participant.id);
    if (room.participants.size === 0) {
      rooms.delete(room.code);
      scheduleSaveRooms();
    } else {
      reassignHostIfNeeded(room);
      broadcastState(room, true);
    }
    return { left: true };
  }

  if (msg.type === 'CHAT') {
    const text = sanitizeText(msg.text, 180);
    if (!text) return {};
    const chatMessage: ChatMessage = {
      id: generateId('msg'),
      senderId: participant.id,
      senderName: participant.name,
      teamId: participant.teamId,
      text,
      timestamp: Date.now(),
    };
    room.chat.push(chatMessage);
    if (room.chat.length > 80) room.chat.shift();
    broadcast(room, { type: 'CHAT_MESSAGE', message: chatMessage });
    scheduleSaveRooms();
    return {};
  }

  if (msg.type === 'SELECT_TEAM') {
    if (room.status !== 'LOBBY') return {};
    if (!VALID_TEAM_IDS.has(msg.teamId)) return {};
    const takenBy = getParticipantByTeam(room, msg.teamId);
    if (takenBy && takenBy.id !== participant.id) {
      return { error: `${TEAM_MAP[msg.teamId].shortName} is already taken.` };
    }
    participant.teamId = msg.teamId;
    broadcastState(room, true);
    return {};
  }

  if (msg.type === 'SET_OPTIONS') {
    if (!participant.isHost) return {};
    if (
      msg.mode &&
      (msg.mode === 'CLASSIC_RETENTIONS' || msg.mode === 'OPEN_MEGA') &&
      room.status === 'LOBBY'
    ) {
      room.mode = msg.mode;
      room.teams = buildInitialTeams(room.mode, PLAYERS);
    }
    if (msg.speed === 1 || msg.speed === 2 || msg.speed === 3) {
      room.speed = msg.speed;
    }
    if (Array.isArray(msg.enabledSlots) && room.status === 'LOBBY') {
      const cleaned = msg.enabledSlots.filter((s): s is AuctionSetId => VALID_SET_IDS.has(s));
      const unique = Array.from(new Set(cleaned));
      if (unique.length === 0) {
        return { error: 'Keep at least one auction slot enabled.' };
      }
      room.enabledSlots = unique;
    }
    broadcastState(room, true);
    return {};
  }

  if (msg.type === 'JUMP_TO_SLOT') {
    if (!participant.isHost) return {};
    if (!VALID_SET_IDS.has(msg.setId)) return {};
    if (room.status !== 'PLAYING' && room.status !== 'PAUSED') return {};

    const lotAlreadyDecided = room.phase === 'SOLD' || room.phase === 'UNSOLD';
    const splitIndex = lotAlreadyDecided ? room.lotIndex + 1 : room.lotIndex;
    const alreadyProcessed = room.queue.slice(0, splitIndex);
    const soldOrUnsoldIds = new Set<string>([
      ...room.teams.flatMap((t) => t.squad.map((e) => e.player.id)),
      ...room.unsoldPlayers.map((p) => p.id),
    ]);
    const remainingFromCurrent = room.queue
      .slice(splitIndex)
      .filter((p) => !soldOrUnsoldIds.has(p.id));

    let targetSlotPlayers = remainingFromCurrent.filter((p) => p.setId === msg.setId);
    const othersRemaining = remainingFromCurrent.filter((p) => p.setId !== msg.setId);

    if (targetSlotPlayers.length === 0) {
      targetSlotPlayers = PLAYERS.filter(
        (p) => p.setId === msg.setId && !soldOrUnsoldIds.has(p.id)
      );
      if (!room.enabledSlots.includes(msg.setId) && targetSlotPlayers.length > 0) {
        room.enabledSlots = [...room.enabledSlots, msg.setId];
      }
    }

    if (targetSlotPlayers.length === 0) {
      return { error: 'No remaining players left in that slot.' };
    }

    room.queue = [...alreadyProcessed, ...targetSlotPlayers, ...othersRemaining];
    room.status = 'PLAYING';
    setupLot(room, splitIndex);
    broadcastState(room, true);
    return {};
  }

  if (msg.type === 'START_AUCTION' || msg.type === 'RESTART_AUCTION') {
    if (!participant.isHost) return {};
    const err = startRoomAuction(room);
    return err ? { error: err } : {};
  }

  if (msg.type === 'RETURN_TO_LOBBY') {
    if (!participant.isHost) return {};
    room.status = 'LOBBY';
    room.teams = buildInitialTeams(room.mode, PLAYERS);
    room.queue = [];
    room.unsoldPlayers = [];
    room.bidLog = [];
    room.pendingRtm = null;
    room.auctioneerCall = 'Waiting for friends to join…';
    broadcastState(room, true);
    return {};
  }

  if (msg.type === 'PAUSE_TOGGLE') {
    if (!participant.isHost) return {};
    if (room.status === 'PLAYING' && msg.paused) {
      room.status = 'PAUSED';
      broadcastState(room, true);
    } else if (room.status === 'PAUSED' && !msg.paused) {
      room.status = 'PLAYING';
      broadcastState(room, true);
    }
    return {};
  }

  if (msg.type === 'FINISH_AUCTION') {
    if (!participant.isHost) return {};
    room.status = 'SUMMARY';
    broadcastState(room, true);
    return {};
  }

  if (msg.type === 'RUN_UNSOLD_ROUND') {
    if (!participant.isHost || room.unsoldPlayers.length === 0) return {};
    room.queue = [...room.unsoldPlayers];
    room.unsoldPlayers = [];
    room.isUnsoldRound = true;
    room.status = 'PLAYING';
    setupLot(room, 0);
    broadcastState(room, true);
    return {};
  }

  if (msg.type === 'NEXT_LOT') {
    if (!participant.isHost) return {};
    if (room.status !== 'PLAYING') return {};
    if (room.phase !== 'SOLD' && room.phase !== 'UNSOLD') return {};
    setupLot(room, room.lotIndex + 1);
    broadcastState(room, true);
    return {};
  }

  if (msg.type === 'BID') {
    if (room.status !== 'PLAYING' || room.phase !== 'BIDDING') return {};
    const player = room.queue[room.lotIndex];
    if (!player) return {};
    if (participant.passedCurrentLot) return {};
    if (room.hasBids && room.highestBidderId === participant.teamId) return {};

    const team = room.teams.find((t) => t.id === participant.teamId);
    if (!team) return {};

    const jump =
      typeof msg.jumpAddCr === 'number' && Number.isFinite(msg.jumpAddCr)
        ? Math.max(0, Math.min(5, msg.jumpAddCr))
        : 0;
    const standardNext = getNextBidAmount(room.currentBidCr, room.hasBids, player.basePriceCr);
    const targetBid = roundCr(standardNext + jump);

    const check = canTeamBid(team, player, targetBid);
    if (!check.allowed) {
      return { error: check.reason || 'Bid not allowed.' };
    }

    room.currentBidCr = targetBid;
    room.hasBids = true;
    room.highestBidderId = team.id;
    room.timerRemainingMs = LOT_TIMER_DURATION_MS;
    room.lastTickSecond = 8;
    room.bidFlashKey += 1;
    room.auctioneerCall = `${formatCr(targetBid)} with ${team.shortName} (${participant.name})!`;
    pushEvent(
      room,
      player.name,
      'BID',
      `${team.shortName} (${participant.name}) bids ${formatCr(targetBid)}`,
      team.id,
      targetBid
    );
    broadcastSound(room, 'BID_USER', team.id);
    broadcastState(room, true);
    return {};
  }

  if (msg.type === 'PASS_LOT') {
    if (room.status !== 'PLAYING' || room.phase !== 'BIDDING') return {};
    if (room.hasBids && room.highestBidderId === participant.teamId) return {};
    participant.passedCurrentLot = true;

    const player = room.queue[room.lotIndex];
    const now = Date.now();
    const connectedHumans = Array.from(room.participants.values()).filter((p) =>
      isParticipantConnected(p, now)
    );
    const anyHumanStillActive = connectedHumans.some((p) => {
      if (p.passedCurrentLot) return false;
      if (room.hasBids && room.highestBidderId === p.teamId) return false;
      if (!player) return false;
      const t = room.teams.find((x) => x.id === p.teamId);
      if (!t) return false;
      const nextAsk = getNextBidAmount(room.currentBidCr, room.hasBids, player.basePriceCr);
      return canTeamBid(t, player, nextAsk).allowed;
    });

    if (!anyHumanStillActive) {
      closeBidding(room);
    } else {
      broadcastState(room, true);
    }
    return {};
  }

  if (msg.type === 'RTM_DECISION') {
    if (room.phase !== 'RTM_OFFER' || !room.pendingRtm) return {};
    if (participant.teamId !== room.pendingRtm.rtmTeamId) return {};
    const player = room.queue[room.lotIndex];
    if (!player) return {};

    const { rtmTeamId, winningTeamId, originalBidCr } = room.pendingRtm;
    if (!msg.useRtm) {
      pushEvent(
        room,
        player.name,
        'RTM_DECLINED',
        `${TEAM_MAP[rtmTeamId].shortName} declined to use RTM`
      );
      finalizeSale(room, winningTeamId, originalBidCr, player, 'AUCTION');
      return {};
    }

    pushEvent(
      room,
      player.name,
      'RTM_USED',
      `${TEAM_MAP[rtmTeamId].shortName} exercised Right-To-Match!`,
      rtmTeamId,
      originalBidCr
    );
    broadcastSound(room, 'RTM');
    room.phase = 'RTM_COUNTER';
    room.auctioneerCall = `${TEAM_MAP[rtmTeamId].shortName} played RTM! ${TEAM_MAP[winningTeamId].shortName} gets one counter-bid.`;
    broadcastState(room, true);
    return {};
  }

  if (msg.type === 'RTM_COUNTER') {
    if (room.phase !== 'RTM_COUNTER' || !room.pendingRtm) return {};
    if (participant.teamId !== room.pendingRtm.winningTeamId) return {};
    const player = room.queue[room.lotIndex];
    if (!player) return {};

    const { rtmTeamId, winningTeamId, originalBidCr } = room.pendingRtm;
    const winTeam = room.teams.find((t) => t.id === winningTeamId)!;
    const submitted =
      typeof msg.finalBidCr === 'number' && Number.isFinite(msg.finalBidCr)
        ? roundCr(Math.max(originalBidCr, msg.finalBidCr))
        : originalBidCr;
    const finalBidCr = canTeamBid(winTeam, player, submitted).allowed ? submitted : originalBidCr;

    pushEvent(
      room,
      player.name,
      'RTM_COUNTER',
      `${winTeam.shortName} set final counter-bid at ${formatCr(finalBidCr)}`,
      winningTeamId,
      finalBidCr
    );

    room.pendingRtm = { ...room.pendingRtm, counterBidCr: finalBidCr };
    room.phase = 'RTM_CONFIRM';
    room.auctioneerCall = `${TEAM_MAP[rtmTeamId].shortName}: match ${formatCr(finalBidCr)} or walk away?`;
    broadcastState(room, true);
    return {};
  }

  if (msg.type === 'RTM_CONFIRM') {
    if (room.phase !== 'RTM_CONFIRM' || !room.pendingRtm) return {};
    if (participant.teamId !== room.pendingRtm.rtmTeamId) return {};
    const player = room.queue[room.lotIndex];
    if (!player) return {};

    const { rtmTeamId, winningTeamId, counterBidCr } = room.pendingRtm;
    const rtmTeam = room.teams.find((t) => t.id === rtmTeamId)!;
    if (msg.match && canTeamBid(rtmTeam, player, counterBidCr).allowed) {
      finalizeSale(room, rtmTeamId, counterBidCr, player, 'RTM', rtmTeamId);
    } else {
      pushEvent(
        room,
        player.name,
        'RTM_DECLINED',
        `${rtmTeam.shortName} walked away at ${formatCr(counterBidCr)}`,
        rtmTeamId
      );
      finalizeSale(room, winningTeamId, counterBidCr, player, 'AUCTION', rtmTeamId);
    }
  }

  return {};
}

function handleClientMessage(ws: WebSocket, raw: string): void {
  let msg: ClientToServerMessage;
  try {
    msg = JSON.parse(raw);
  } catch {
    sendTo(ws, { type: 'ERROR', message: 'Invalid message format.' });
    return;
  }
  if (!msg || typeof msg.type !== 'string') return;

  if (msg.type === 'PING') {
    sendTo(ws, { type: 'PONG' });
    return;
  }

  if (isWsRateLimited(ws)) {
    sendTo(ws, { type: 'ERROR', message: 'Too many requests. Please slow down.' });
    return;
  }

  const meta = socketMetaMap.get(ws)!;

  if (msg.type === 'CREATE_ROOM') {
    const result = createRoomRecord(msg.name, msg.teamId, msg.mode, ws);
    if (!result.ok) {
      sendTo(ws, { type: 'ERROR', message: result.error });
      return;
    }
    meta.roomCode = result.room.code;
    meta.participantId = result.participant.id;
    sendTo(ws, {
      type: 'JOINED',
      roomCode: result.room.code,
      participantId: result.participant.id,
      reconnectToken: result.participant.token,
      snapshot: buildSnapshot(result.room, true),
    });
    return;
  }

  if (msg.type === 'JOIN_ROOM') {
    const result = joinRoomRecord(msg.code, msg.name, msg.preferredTeamId, msg.reconnectToken, ws);
    if (!result.ok) {
      sendTo(ws, { type: 'ERROR', message: result.error });
      return;
    }
    meta.roomCode = result.room.code;
    meta.participantId = result.participant.id;
    sendTo(ws, {
      type: 'JOINED',
      roomCode: result.room.code,
      participantId: result.participant.id,
      reconnectToken: result.participant.token,
      snapshot: buildSnapshot(result.room, result.participant.isHost),
    });
    return;
  }

  if (!meta.roomCode || !meta.participantId) {
    sendTo(ws, { type: 'ERROR', message: 'Not connected to an auction room.' });
    return;
  }
  const room = rooms.get(meta.roomCode);
  if (!room) {
    sendTo(ws, { type: 'ERROR', message: 'Auction room no longer exists.' });
    return;
  }
  const participant = room.participants.get(meta.participantId);
  if (!participant) return;

  const outcome = executeRoomAction(room, participant, msg);
  if (outcome.left) {
    meta.roomCode = null;
    meta.participantId = null;
    sendTo(ws, { type: 'LEFT' });
    return;
  }
  if (outcome.error) {
    sendTo(ws, { type: 'ERROR', message: outcome.error });
  }
}

function authenticateHttpParticipant(
  roomCodeRaw: string,
  req: express.Request
): { room: AuctionRoom; participant: InternalParticipant } | null {
  const code = normalizeRoomCode(roomCodeRaw);
  const room = rooms.get(code);
  if (!room) return null;
  const pid = sanitizeText(req.header('x-participant-id'), 64);
  const token = sanitizeText(req.header('x-reconnect-token'), 128);
  if (!pid || !token) return null;
  const participant = room.participants.get(pid);
  if (!participant) return null;
  // Constant-time comparison
  const a = Buffer.from(participant.token);
  const b = Buffer.from(token);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  participant.connected = true;
  participant.lastSeenAt = Date.now();
  return { room, participant };
}

async function fetchWikiSummaryThumb(title: string, requireCricketMatch: boolean): Promise<string | null> {
  const slug = encodeURIComponent(title.replace(/\s+/g, '_'));
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3800);
  try {
    const resp = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${slug}`, {
      headers: {
        'User-Agent': 'IPLAuctionApp/1.0 (https://localhost)',
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      type?: string;
      description?: string;
      extract?: string;
      thumbnail?: { source?: string };
      originalimage?: { source?: string };
    };
    if (data.type === 'disambiguation') return null;
    const textCheck = `${data.description ?? ''} ${data.extract ?? ''}`;
    if (requireCricketMatch && !CRICKET_KEYWORDS_RE.test(textCheck)) {
      return null;
    }
    const candidate = data.thumbnail?.source || data.originalimage?.source;
    if (!candidate) return null;
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' || !ALLOWED_PHOTO_HOSTS.has(parsed.hostname)) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

async function resolvePlayerPhotoUrl(canonicalName: string): Promise<string | null> {
  const key = canonicalName.toLowerCase();
  const cached = photoUrlCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.url;
  }

  let url = await fetchWikiSummaryThumb(canonicalName, true);
  if (!url) {
    url = await fetchWikiSummaryThumb(`${canonicalName} (cricketer)`, false);
  }
  if (!url) {
    url = await fetchWikiSummaryThumb(`${canonicalName} (Indian cricketer)`, false);
  }

  photoUrlCache.set(key, {
    url,
    expiresAt: Date.now() + (url ? PHOTO_CACHE_TTL_MS : PHOTO_MISS_TTL_MS),
  });
  return url;
}

const SERVER_TICK_MS = 200;
setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms.entries()) {
    if (now - room.lastActivityAt > ROOM_TTL_MS) {
      rooms.delete(code);
      continue;
    }

    if (room.status !== 'PLAYING') continue;
    const player = room.queue[room.lotIndex];
    if (!player) continue;
    if (
      room.phase === 'RTM_OFFER' ||
      room.phase === 'RTM_COUNTER' ||
      room.phase === 'RTM_CONFIRM'
    ) {
      continue;
    }

    const dt = SERVER_TICK_MS * room.speed;

    if (room.phase === 'SOLD' || room.phase === 'UNSOLD') {
      room.soldAdvanceDelayMs -= dt;
      if (room.soldAdvanceDelayMs <= 0) {
        setupLot(room, room.lotIndex + 1);
        broadcastState(room, true);
      }
      continue;
    }

    if (room.phase === 'BIDDING') {
      room.timerRemainingMs = Math.max(0, room.timerRemainingMs - dt);
      const ratio = room.timerRemainingMs / LOT_TIMER_DURATION_MS;
      const sec = Math.ceil(room.timerRemainingMs / 1000);

      if (sec < room.lastTickSecond && sec <= 3 && sec >= 1) {
        room.lastTickSecond = sec;
        broadcastSound(room, sec === 1 ? 'TICK_URGENT' : 'TICK');
      }

      if (room.hasBids && room.highestBidderId) {
        if (ratio < 0.22) {
          room.auctioneerCall = `Final call for ${TEAM_MAP[room.highestBidderId].shortName}!`;
        } else if (ratio < 0.45) {
          room.auctioneerCall = `Going twice to ${TEAM_MAP[room.highestBidderId].shortName}…`;
        } else if (ratio < 0.68) {
          room.auctioneerCall = `Going once to ${TEAM_MAP[room.highestBidderId].shortName}…`;
        }
      } else if (ratio < 0.45) {
        room.auctioneerCall = 'Any opening bids from friends? Final call…';
      }

      if (room.timerRemainingMs <= 0) {
        closeBidding(room);
      } else {
        broadcastState(room, false);
      }
    }
  }
}, SERVER_TICK_MS);

loadRoomsFromDisk();

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  const frontendOrigin = process.env.FRONTEND_ORIGIN;
  app.use((req, res, next) => {
    const requestOrigin = req.get('Origin');
    if (frontendOrigin && requestOrigin === frontendOrigin) {
      res.setHeader('Access-Control-Allow-Origin', frontendOrigin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, x-participant-id, x-reconnect-token'
      );
      if (req.method === 'OPTIONS') {
        res.sendStatus(204);
        return;
      }
    }
    next();
  });
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, activeRooms: rooms.size, playerCount: PLAYERS.length });
  });

  // Secure allowlisted Wikipedia/Wikimedia proxy for authentic player portraits
  app.get('/api/player-photo', async (req, res) => {
    const rawName = sanitizeText(req.query.name, 80);
    const canonical = PLAYER_NAME_ALLOWLIST.get(rawName.toLowerCase());
    if (!canonical) {
      res.status(404).end();
      return;
    }

    try {
      const photoUrl = await resolvePlayerPhotoUrl(canonical);
      if (!photoUrl) {
        res.setHeader('Cache-Control', 'public, max-age=1800');
        res.status(404).end();
        return;
      }

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      try {
        const imgResp = await fetch(photoUrl, {
          headers: { 'User-Agent': 'IPLAuctionApp/1.0 (https://localhost)' },
          signal: controller.signal,
        });
        if (!imgResp.ok) {
          res.status(404).end();
          return;
        }
        const contentType = imgResp.headers.get('content-type') || 'image/jpeg';
        if (!contentType.startsWith('image/')) {
          res.status(404).end();
          return;
        }
        const buf = Buffer.from(await imgResp.arrayBuffer());
        res.setHeader('Content-Type', contentType);
        res.setHeader('Cache-Control', 'public, max-age=86400');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.send(buf);
      } finally {
        clearTimeout(timeout);
      }
    } catch {
      res.status(404).end();
    }
  });

  // Live room code availability check
  app.get('/api/rooms/:code', (req, res) => {
    const code = normalizeRoomCode(req.params.code);
    const room = rooms.get(code);
    if (!room) {
      res.status(404).json({ exists: false, message: 'Room not found.' });
      return;
    }
    res.json({
      exists: true,
      code: room.code,
      status: room.status,
      mode: room.mode,
      playerCount: room.participants.size,
      takenTeams: Array.from(room.participants.values()).map((p) => p.teamId),
    });
  });

  // HTTP REST fallback: Create Room
  app.post('/api/rooms', (req, res) => {
    const ip = req.ip || 'anon';
    if (isHttpRateLimited(`create:${ip}`, 10, 10000)) {
      res.status(429).json({ error: 'Too many room requests. Wait a moment.' });
      return;
    }
    const { name, teamId, mode } = req.body ?? {};
    const result = createRoomRecord(name, teamId, mode, null);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.status(201).json({
      roomCode: result.room.code,
      participantId: result.participant.id,
      reconnectToken: result.participant.token,
      snapshot: buildSnapshot(result.room, true),
    });
  });

  // HTTP REST fallback: Join / Reconnect Room
  app.post('/api/rooms/:code/join', (req, res) => {
    const ip = req.ip || 'anon';
    if (isHttpRateLimited(`join:${ip}`, 20, 10000)) {
      res.status(429).json({ error: 'Too many join attempts. Wait a moment.' });
      return;
    }
    const { name, preferredTeamId, reconnectToken } = req.body ?? {};
    const result = joinRoomRecord(req.params.code, name, preferredTeamId, reconnectToken, null);
    if (!result.ok) {
      res.status(404).json({ error: result.error });
      return;
    }
    res.json({
      roomCode: result.room.code,
      participantId: result.participant.id,
      reconnectToken: result.participant.token,
      snapshot: buildSnapshot(result.room, result.participant.isHost),
    });
  });

  // HTTP REST fallback: Poll authoritative state (auth via headers, never query tokens)
  app.get('/api/rooms/:code/state', (req, res) => {
    const auth = authenticateHttpParticipant(req.params.code, req);
    if (!auth) {
      res.status(401).json({ error: 'Room session expired or unauthorized.' });
      return;
    }
    const sinceParam = Number(req.query.since || 0);
    const recentSounds = auth.room.pendingSounds.filter((s) => s.at > sinceParam);
    res.json({
      snapshot: buildSnapshot(auth.room, auth.participant.isHost),
      sounds: recentSounds,
      serverTime: Date.now(),
    });
  });

  // HTTP REST fallback: Send room action
  app.post('/api/rooms/:code/action', (req, res) => {
    const auth = authenticateHttpParticipant(req.params.code, req);
    if (!auth) {
      res.status(401).json({ error: 'Room session expired or unauthorized.' });
      return;
    }
    if (isHttpRateLimited(`act:${auth.participant.id}`, 30, 4000)) {
      res.status(429).json({ error: 'Too many requests. Please slow down.' });
      return;
    }
    const action = req.body?.action as ClientToServerMessage | undefined;
    if (!action || typeof action.type !== 'string') {
      res.status(400).json({ error: 'Invalid action.' });
      return;
    }
    if (action.type === 'CREATE_ROOM' || action.type === 'JOIN_ROOM' || action.type === 'PING') {
      res.status(400).json({ error: 'Action not allowed on this endpoint.' });
      return;
    }
    const outcome = executeRoomAction(auth.room, auth.participant, action);
    if (outcome.left) {
      res.json({ ok: true, left: true });
      return;
    }
    if (outcome.error) {
      res.status(400).json({
        ok: false,
        error: outcome.error,
        snapshot: buildSnapshot(auth.room, auth.participant.isHost),
      });
      return;
    }
    res.json({
      ok: true,
      snapshot: buildSnapshot(auth.room, auth.participant.isHost),
    });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16 * 1024 });

  wss.on('connection', (ws) => {
    socketMetaMap.set(ws, {
      roomCode: null,
      participantId: null,
      actionTimestamps: [],
    });

    ws.on('message', (data) => {
      const text = typeof data === 'string' ? data : data.toString('utf8');
      handleClientMessage(ws, text);
    });

    ws.on('close', () => detachSocket(ws));
    ws.on('error', () => detachSocket(ws));
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0');
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
