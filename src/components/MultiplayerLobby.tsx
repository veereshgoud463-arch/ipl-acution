import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Crown,
  Link2,
  ListChecks,
  Lock,
  Users,
  Wifi,
  AlertTriangle,
} from 'lucide-react';
import type { AuctionMode, AuctionSetId, Player, TeamId } from '../types';
import { OVERSEAS_MAX, SQUAD_MAX, SQUAD_MIN, TOTAL_MEGA_PURSE, XI_OVERSEAS_MAX } from '../types';
import { TEAMS } from '../data/teams';
import type { RoomParticipant, RoomSnapshot } from '../shared/multiplayerTypes';
import { formatCr, roundCr } from '../engine/auctionEngine';
import { extractRoomCode } from '../hooks/useMultiplayerClient';
import { serverApiUrl } from '../utils/serverUrl';
import { TeamCrest } from './TeamCrest';
import { PlayerAvatar } from './PlayerPortrait';
import { IplRulesModal } from './IplRulesModal';

async function copyTextReliable(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback for sandboxed iframes
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    ta.setAttribute('readonly', '');
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

interface MultiplayerLobbyProps {
  allPlayers: Player[];
  snapshot: RoomSnapshot | null;
  myParticipant: RoomParticipant | null;
  connecting: boolean;
  error: string | null;
  initialJoinCode?: string;
  onClearError: () => void;
  onCreateRoom: (name: string, teamId: TeamId, mode: AuctionMode) => void;
  onJoinRoom: (code: string, name: string, preferredTeamId?: TeamId) => void;
  onSelectTeam: (teamId: TeamId) => void;
  onSetOptions: (opts: { mode?: AuctionMode; enabledSlots?: AuctionSetId[] }) => void;
  onStartAuction: () => void;
  onLeaveRoom: () => void;
  onBackToTitle: () => void;
}

export function MultiplayerLobby({
  allPlayers,
  snapshot,
  myParticipant,
  connecting,
  error,
  initialJoinCode = '',
  onClearError,
  onCreateRoom,
  onJoinRoom,
  onSelectTeam,
  onSetOptions,
  onStartAuction,
  onLeaveRoom,
  onBackToTitle,
}: MultiplayerLobbyProps) {
  const [entryTab, setEntryTab] = useState<'CREATE' | 'JOIN'>(
    initialJoinCode ? 'JOIN' : 'CREATE'
  );
  const [displayName, setDisplayName] = useState<string>(() => {
    try {
      return localStorage.getItem('ipl_auction_player_name_v1') || '';
    } catch {
      return '';
    }
  });
  const [joinCode, setJoinCode] = useState<string>(initialJoinCode.toUpperCase());
  const [createTeamId, setCreateTeamId] = useState<TeamId>('CSK');
  const [createMode, setCreateMode] = useState<AuctionMode>('CLASSIC_RETENTIONS');
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);
  const [slotsPanelOpen, setSlotsPanelOpen] = useState(true);
  const [expandedSlotId, setExpandedSlotId] = useState<AuctionSetId | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [roomLookup, setRoomLookup] = useState<{
    status: 'idle' | 'checking' | 'found' | 'not_found';
    playerCount?: number;
    roomStatus?: string;
  }>({ status: 'idle' });

  useEffect(() => {
    const code = extractRoomCode(joinCode);
    if (entryTab !== 'JOIN' || snapshot || code.length < 6) {
      setRoomLookup({ status: 'idle' });
      return;
    }
    let cancelled = false;
    setRoomLookup({ status: 'checking' });
    const timer = window.setTimeout(async () => {
      try {
        const resp = await fetch(serverApiUrl(`/api/rooms/${encodeURIComponent(code)}`));
        if (cancelled) return;
        if (resp.ok) {
          const data = await resp.json();
          setRoomLookup({
            status: 'found',
            playerCount: data.playerCount,
            roomStatus: data.status,
          });
        } else {
          setRoomLookup({ status: 'not_found' });
        }
      } catch {
        if (!cancelled) setRoomLookup({ status: 'idle' });
      }
    }, 280);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [entryTab, joinCode, snapshot]);

  const persistName = (val: string) => {
    setDisplayName(val);
    try {
      localStorage.setItem('ipl_auction_player_name_v1', val);
    } catch {
      // ignore
    }
  };

  const handleCopyCode = async () => {
    if (!snapshot) return;
    const ok = await copyTextReliable(snapshot.code);
    if (ok) {
      setCopyError(null);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } else {
      setCopyError(`Copy blocked by browser — share code manually: ${snapshot.code}`);
    }
  };

  const handleCopyLink = async () => {
    if (!snapshot) return;
    const url = `${window.location.origin}${window.location.pathname}?room=${snapshot.code}`;
    const ok = await copyTextReliable(url);
    if (ok) {
      setCopyError(null);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } else {
      setCopyError(`Copy blocked — share this link manually: ${url}`);
    }
  };

  // ========================
  // VIEW 1: CREATE / JOIN ROOM
  // ========================
  if (!snapshot || !myParticipant) {
    return (
      <div className="relative flex min-h-screen w-full flex-col overflow-x-hidden bg-[#06123B] text-[#F4F7FF]">
        {!imgFailed && (
          <img
            src="/src/assets/images/ipl_broadcast_backdrop_1798520671269.jpg"
            alt=""
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="fixed inset-0 h-full w-full object-cover opacity-55"
          />
        )}
        <div
          className="fixed inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(6,18,59,0.72) 0%, rgba(7,20,66,0.88) 100%)',
          }}
        />

        <div className="relative z-10 mx-auto flex w-full max-w-xl flex-1 flex-col justify-center px-6 py-10">
          <div className="mb-6 flex items-center justify-between gap-3">
            <button
              onClick={onBackToTitle}
              className="flex w-fit items-center gap-2 text-xs font-medium text-[#C3D2F6] transition-colors hover:text-white"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Back to Title</span>
            </button>
            <button
              onClick={() => setRulesOpen(true)}
              className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-[#F4B400]/40 bg-[#0A1D56]/85 px-3 py-1.5 text-xs font-medium text-[#FFD166] transition-colors hover:border-[#F4B400] hover:bg-[#143082]"
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span>IPL Rules</span>
            </button>
          </div>

          <div className="rounded-xl border border-[#F4B400]/35 bg-[#0A1D56]/92 p-6 shadow-2xl sm:p-8">
            <div className="flex items-center gap-2 text-xs text-[#FFD166]">
              <Users className="h-3.5 w-3.5" />
              <span>Friends Only · No Bots · 2 to 10 Players</span>
            </div>
            <h1
              className="mt-1.5 text-3xl font-bold tracking-tight text-white"
              style={{ fontFamily: 'Barlow Condensed, sans-serif' }}
            >
              IPL Auction Room
            </h1>

            <div className="mt-5 grid grid-cols-2 gap-1 rounded-md border border-white/15 bg-[#06123B] p-1">
              <button
                onClick={() => {
                  setEntryTab('CREATE');
                  onClearError();
                }}
                className={`rounded py-2 text-xs font-semibold transition-colors ${
                  entryTab === 'CREATE'
                    ? 'bg-[#F4B400] text-[#06123B]'
                    : 'text-[#C3D2F6] hover:text-white'
                }`}
              >
                Create Invite Code
              </button>
              <button
                onClick={() => {
                  setEntryTab('JOIN');
                  onClearError();
                }}
                className={`rounded py-2 text-xs font-semibold transition-colors ${
                  entryTab === 'JOIN'
                    ? 'bg-[#F4B400] text-[#06123B]'
                    : 'text-[#C3D2F6] hover:text-white'
                }`}
              >
                Join With Code
              </button>
            </div>

            {error && (
              <div className="mt-4 flex items-start gap-2 rounded-md border border-[#F43F5E]/60 bg-[#F43F5E]/15 px-3.5 py-2.5 text-xs text-[#FFE4E6]">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className="mt-5 space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#DCE6FF]">
                  Your Name
                </label>
                <input
                  type="text"
                  maxLength={22}
                  value={displayName}
                  onChange={(e) => persistName(e.target.value)}
                  placeholder="Enter your name"
                  className="w-full rounded-md border border-white/20 bg-[#06123B] px-3.5 py-2.5 text-sm text-white placeholder:text-[#7E96CA] focus:border-[#F4B400] focus:outline-none"
                />
              </div>

              {entryTab === 'CREATE' ? (
                <>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-[#DCE6FF]">
                      Auction Format
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          ['CLASSIC_RETENTIONS', 'Retentions & RTM'],
                          ['OPEN_MEGA', 'Open Mega (₹120 Cr)'],
                        ] as [AuctionMode, string][]
                      ).map(([m, label]) => (
                        <button
                          key={m}
                          onClick={() => setCreateMode(m)}
                          className={`rounded-md border px-3 py-2.5 text-xs font-medium transition-colors ${
                            createMode === m
                              ? 'border-[#F4B400] bg-[#F4B400]/20 text-[#FFD166]'
                              : 'border-white/15 bg-[#06123B] text-[#C3D2F6] hover:border-white/30'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-[#DCE6FF]">
                      Your Franchise
                    </label>
                    <div className="grid grid-cols-5 gap-1.5">
                      {TEAMS.map((t) => (
                        <button
                          key={t.id}
                          onClick={() => setCreateTeamId(t.id)}
                          className={`flex flex-col items-center gap-1 rounded-md border p-2 transition-colors ${
                            createTeamId === t.id
                              ? 'border-[#F4B400] bg-[#143082]'
                              : 'border-white/12 bg-[#06123B] hover:border-white/30'
                          }`}
                          title={t.name}
                        >
                          <TeamCrest teamId={t.id} size={26} />
                          <span className="font-mono text-[10px] text-white">{t.id}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <p className="rounded-md border border-white/12 bg-[#06123B]/80 px-3.5 py-2.5 text-[11px] leading-relaxed text-[#C3D2F6]">
                    Only the friends who join with your code play this auction — no bots. If 2
                    friends join, only those 2 franchises compete.
                  </p>

                  <button
                    onClick={() =>
                      onCreateRoom(displayName.trim() || 'Host', createTeamId, createMode)
                    }
                    disabled={connecting}
                    className="w-full rounded-md bg-[#F4B400] py-3 text-sm font-semibold text-[#06123B] transition-colors hover:bg-[#FFD166] disabled:opacity-50"
                  >
                    {connecting ? 'Creating Room…' : 'Create Room & Get Code'}
                  </button>
                </>
              ) : (
                <>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-[#DCE6FF]">
                      Invite Code or Link
                    </label>
                    <input
                      type="text"
                      value={joinCode}
                      onChange={(e) => {
                        setJoinCode(extractRoomCode(e.target.value));
                        onClearError();
                      }}
                      placeholder="e.g. K7M4PX or paste link"
                      className="w-full rounded-md border border-white/20 bg-[#06123B] px-4 py-3 text-center font-mono text-xl font-semibold tracking-[0.28em] text-[#FFD166] placeholder:text-sm placeholder:tracking-normal placeholder:text-[#5B75B0] focus:border-[#F4B400] focus:outline-none"
                    />
                    {roomLookup.status === 'checking' && (
                      <div className="mt-2 text-xs text-[#C3D2F6]">Checking room code…</div>
                    )}
                    {roomLookup.status === 'found' && (
                      <div className="mt-2 flex items-center gap-1.5 text-xs text-[#34D399]">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                        <span>
                          Room found · {roomLookup.playerCount}{' '}
                          {roomLookup.playerCount === 1 ? 'friend' : 'friends'} waiting
                          {roomLookup.roomStatus !== 'LOBBY' ? ' (auction in progress)' : ''}
                        </span>
                      </div>
                    )}
                    {roomLookup.status === 'not_found' && (
                      <div className="mt-2 flex items-center gap-1.5 text-xs text-[#FDA4AF]">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        <span>Room not found — check the code and make sure you opened the same app link.</span>
                      </div>
                    )}
                  </div>

                  <p className="rounded-md border border-white/12 bg-[#06123B]/80 px-3.5 py-2.5 text-[11px] leading-relaxed text-[#C3D2F6]">
                    Ask your friend to click <strong>Copy Link</strong> so everyone opens the exact
                    same server URL.
                  </p>

                  <button
                    onClick={() => {
                      const code = extractRoomCode(joinCode);
                      if (code.length < 4) return;
                      onJoinRoom(code, displayName.trim() || 'Friend');
                    }}
                    disabled={connecting || extractRoomCode(joinCode).length < 4}
                    className="w-full rounded-md bg-[#F4B400] py-3 text-sm font-semibold text-[#06123B] transition-colors hover:bg-[#FFD166] disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    {connecting ? 'Joining Room…' : 'Join Auction Room'}
                  </button>
                </>
              )}
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-white/12 pt-4 text-[11px] text-[#B2C4F0]">
              <span>
                Squad {SQUAD_MIN}–{SQUAD_MAX} · Max {OVERSEAS_MAX} OS · Max {XI_OVERSEAS_MAX} OS in XI · ₹{TOTAL_MEGA_PURSE} Cr
              </span>
              <button
                type="button"
                onClick={() => setRulesOpen(true)}
                className="font-medium text-[#FFD166] hover:underline"
              >
                View Rules
              </button>
            </div>
          </div>
        </div>
        <IplRulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} />
      </div>
    );
  }

  // ========================
  // VIEW 2: LIVE FRIENDS-ONLY LOBBY
  // ========================
  const isHost = myParticipant.isHost;
  const connectedCount = snapshot.participants.filter((p) => p.connected).length;
  const hasEnoughPlayers = connectedCount >= 2;

  return (
    <div className="relative flex min-h-screen w-full flex-col overflow-x-hidden bg-[#06123B] text-[#F4F7FF]">
      {!imgFailed && (
        <img
          src="/src/assets/images/ipl_broadcast_backdrop_1798520671269.jpg"
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="fixed inset-0 h-full w-full object-cover opacity-50"
        />
      )}
      <div
        className="fixed inset-0"
        style={{
          background:
            'linear-gradient(180deg, rgba(6,18,59,0.72) 0%, rgba(6,18,59,0.92) 100%)',
        }}
      />

      <div className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 flex-col px-6 py-8 lg:px-10">
        {/* Lobby Header */}
        <div className="flex flex-wrap items-center justify-between gap-5 border-b border-[#F4B400]/30 pb-6">
          <div className="flex items-center gap-4">
            <button
              onClick={onLeaveRoom}
              className="flex h-10 w-10 items-center justify-center rounded-md border border-white/20 bg-[#0A1D56]/70 text-[#DCE6FF] transition-colors hover:border-[#F4B400] hover:text-white"
              title="Leave room"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div>
              <div
                className={`flex items-center gap-2 text-xs font-medium ${
                  hasEnoughPlayers ? 'text-[#34D399]' : 'text-[#FDE047]'
                }`}
              >
                <Wifi className="h-3.5 w-3.5" />
                <span>
                  {connectedCount} {connectedCount === 1 ? 'Friend' : 'Friends'} Joined
                  {!hasEnoughPlayers ? ' · Need at least 2' : ' · Ready to play'}
                </span>
                <span aria-hidden="true" className="text-white/30">·</span>
                <span className="text-[#DCE6FF]">Friends Only (No Bots)</span>
              </div>
              <h1
                className="text-3xl font-bold tracking-tight text-white"
                style={{ fontFamily: 'Barlow Condensed, sans-serif' }}
              >
                Waiting Room
              </h1>
            </div>
          </div>

          {/* Invite Code Share Panel */}
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-[#F4B400]/55 bg-[#0A1D56]/92 px-4 py-2.5 shadow-lg">
            <div>
              <div className="text-[10px] tracking-wider text-[#C3D2F6]">INVITE CODE</div>
              <div className="font-mono text-2xl font-bold tracking-[0.22em] text-[#FFD166]">
                {snapshot.code}
              </div>
            </div>
            <div className="flex items-center gap-2 border-l border-white/15 pl-3">
              <button
                onClick={handleCopyCode}
                className="flex items-center gap-1.5 rounded border border-white/20 bg-white/8 px-3 py-2 text-xs font-medium text-white transition-colors hover:border-[#F4B400]"
              >
                {copiedCode ? <Check className="h-3.5 w-3.5 text-[#34D399]" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedCode ? 'Copied' : 'Copy Code'}</span>
              </button>
              <button
                onClick={handleCopyLink}
                className="flex items-center gap-1.5 rounded bg-[#F4B400]/20 px-3 py-2 text-xs font-medium text-[#FFD166] transition-colors hover:bg-[#F4B400]/30"
              >
                {copiedLink ? <Check className="h-3.5 w-3.5 text-[#34D399]" /> : <Link2 className="h-3.5 w-3.5" />}
                <span>{copiedLink ? 'Link Copied' : 'Copy Link'}</span>
              </button>
              <button
                onClick={() => setRulesOpen(true)}
                className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded border border-white/20 bg-white/8 px-3 py-2 text-xs font-medium text-[#FFD166] transition-colors hover:border-[#F4B400]"
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>Rules</span>
              </button>
            </div>
          </div>
        </div>

        <div className="mt-3 text-right text-[11px] text-[#C3D2F6]">
          Friends must open the <strong>same app link</strong> to join code <span className="font-mono text-[#FFD166]">{snapshot.code}</span>.
        </div>

        {/* Insufficient People Warning Banner OR Server/Copy Error */}
        {(error || copyError || !hasEnoughPlayers) && (
          <div className="mt-3 flex items-center gap-2.5 rounded-md border border-[#F43F5E]/60 bg-[#F43F5E]/15 px-4 py-3 text-xs font-medium text-[#FFE4E6]">
            <AlertTriangle className="h-4 w-4 shrink-0 text-[#FDA4AF]" />
            <span>
              {error ||
                copyError ||
                'Insufficient people — share the invite code above and wait for at least 1 more friend to join before starting.'}
            </span>
          </div>
        )}

        {/* Franchise Seat Picker */}
        <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {TEAMS.map((team) => {
            const seatOwner = snapshot.participants.find((p) => p.teamId === team.id);
            const isMine = seatOwner?.id === myParticipant.id;
            const retained =
              snapshot.mode === 'CLASSIC_RETENTIONS'
                ? allPlayers.filter((p) => p.retainedBy === team.id)
                : [];
            const purse =
              snapshot.mode === 'OPEN_MEGA'
                ? TOTAL_MEGA_PURSE
                : roundCr(
                    TOTAL_MEGA_PURSE - retained.reduce((s, p) => s + (p.retentionCostCr ?? 0), 0)
                  );

            return (
              <button
                key={team.id}
                onClick={() => {
                  if (!seatOwner || isMine) onSelectTeam(team.id);
                }}
                disabled={Boolean(seatOwner && !isMine)}
                className={`flex flex-col justify-between rounded-lg border p-4 text-left transition-all ${
                  isMine
                    ? 'border-[#F4B400] bg-[#143082]/95'
                    : seatOwner
                    ? 'border-[#34D399]/55 bg-[#0A254F]/92 cursor-default'
                    : 'border-white/12 bg-[#0A1D56]/72 hover:border-[#F4B400]/55 hover:bg-[#102975]/85'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <TeamCrest teamId={team.id} size={38} />
                  {seatOwner ? (
                    <span className="flex items-center gap-1 text-[11px] font-medium text-[#34D399]">
                      {seatOwner.isHost && <Crown className="h-3 w-3 text-[#FFD166]" />}
                      <span className="max-w-[92px] truncate">
                        {isMine ? 'You' : seatOwner.name}
                      </span>
                    </span>
                  ) : (
                    <span className="text-[10px] text-[#B2C4F0]">Open Seat</span>
                  )}
                </div>

                <div className="mt-3">
                  <div className="text-sm font-semibold text-white">{team.name}</div>
                  <div className="mt-0.5 text-[11px] text-[#B2C4F0]">
                    {seatOwner
                      ? seatOwner.connected
                        ? 'Friend joined'
                        : 'Reconnecting…'
                      : 'Click to claim this team'}
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-white/12 pt-2.5 text-xs">
                  <span className="font-mono font-semibold tabular-nums text-[#FFD166]">
                    {formatCr(purse)}
                  </span>
                  <span className="font-mono text-[11px] text-[#C3D2F6]">
                    {snapshot.mode === 'OPEN_MEGA'
                      ? '0 ret'
                      : `${retained.length} ret · ${team.retentionRtmCount} RTM`}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Host-Only Auction Slots Manager (never sent to or shown for non-host friends) */}
        {isHost && snapshot.slots && snapshot.slots.length > 0 && (() => {
          const hostSlots = snapshot.slots;
          const enabledCount = hostSlots.filter((s) => s.enabled).length;
          const totalActivePlayers = hostSlots
            .filter((s) => s.enabled)
            .reduce((sum, s) => sum + s.totalCount, 0);

          const toggleSlot = (setId: AuctionSetId) => {
            const current = snapshot.enabledSlots;
            const isOn = current.includes(setId);
            if (isOn && current.length <= 1) return; // keep at least 1 slot enabled
            const next = isOn
              ? current.filter((id) => id !== setId)
              : [...current, setId];
            onSetOptions({ enabledSlots: next });
          };

          return (
            <section className="mt-6 overflow-hidden rounded-xl border border-[#F4B400]/45 bg-[#0A1D56]/92 shadow-xl">
              <div className="h-0.5 w-full bg-gradient-to-r from-transparent via-[#F4B400] to-transparent" />
              <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-8 w-8 items-center justify-center rounded-md border border-[#F4B400]/40 bg-[#F4B400]/15 text-[#FFD166]">
                    <ListChecks className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 text-sm font-semibold text-white">
                      <span>Host-Only Slot List</span>
                      <span className="inline-flex items-center gap-1 rounded border border-[#F4B400]/35 bg-[#06123B] px-1.5 py-0.5 text-[10px] font-medium text-[#FFD166]">
                        <Lock className="h-2.5 w-2.5" />
                        Only you
                      </span>
                    </div>
                    <p className="text-[11px] text-[#C3D2F6]">
                      {enabledCount} of {hostSlots.length} slots active · {totalActivePlayers} players in pool · Hidden from friends
                    </p>
                  </div>
                </div>

                <button
                  onClick={() => setSlotsPanelOpen((v) => !v)}
                  className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-white/20 bg-[#06123B] px-3 py-1.5 text-xs font-medium text-[#DCE6FF] transition-colors hover:border-[#F4B400] hover:text-white"
                >
                  <span>{slotsPanelOpen ? 'Hide Slots' : 'Manage Slots'}</span>
                  {slotsPanelOpen ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>

              {slotsPanelOpen && (
                <div className="grid grid-cols-1 gap-2.5 border-t border-white/12 bg-[#06123B]/55 p-4 md:grid-cols-2">
                  {hostSlots.map((slot) => {
                    const isExpanded = expandedSlotId === slot.setId;
                    const disableUncheck = slot.enabled && enabledCount <= 1;

                    return (
                      <div
                        key={slot.setId}
                        className={`overflow-hidden rounded-lg border transition-colors ${
                          slot.enabled
                            ? 'border-[#F4B400]/35 bg-[#0A1D56]/95'
                            : 'border-white/10 bg-[#06123B]/80 opacity-65'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 p-3">
                          <div className="flex min-w-0 items-center gap-2.5">
                            <button
                              type="button"
                              onClick={() => toggleSlot(slot.setId)}
                              disabled={disableUncheck}
                              title={
                                disableUncheck
                                  ? 'At least one slot must remain enabled'
                                  : slot.enabled
                                  ? 'Remove slot from auction'
                                  : 'Include slot in auction'
                              }
                              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors ${
                                slot.enabled
                                  ? 'border-[#F4B400] bg-[#F4B400] text-[#06123B]'
                                  : 'border-white/30 bg-transparent text-transparent hover:border-white/60'
                              } ${disableUncheck ? 'cursor-not-allowed opacity-70' : ''}`}
                              aria-label={`Toggle ${slot.title}`}
                            >
                              <Check className="h-3.5 w-3.5 stroke-[3]" />
                            </button>

                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-[11px] font-bold text-[#FFD166]">
                                  {slot.setId}
                                </span>
                                <span className="truncate text-xs font-semibold text-white">
                                  {slot.title}
                                </span>
                              </div>
                              <div className="truncate text-[11px] text-[#B2C4F0]">
                                {slot.totalCount} in pool · {slot.subtitle}
                              </div>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() =>
                              setExpandedSlotId(isExpanded ? null : slot.setId)
                            }
                            className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded border border-white/15 bg-white/6 px-2.5 py-1 text-[11px] font-medium text-[#DCE6FF] transition-colors hover:border-[#F4B400]/60 hover:text-white"
                          >
                            <span>{isExpanded ? 'Hide' : 'Players'}</span>
                            {isExpanded ? (
                              <ChevronUp className="h-3 w-3" />
                            ) : (
                              <ChevronDown className="h-3 w-3" />
                            )}
                          </button>
                        </div>

                        {isExpanded && (
                          <div className="max-h-48 divide-y divide-white/8 overflow-y-auto border-t border-white/12 bg-[#06123B]/85 px-3 py-1.5 auction-scroll">
                            {slot.players.map((p) => (
                              <div
                                key={p.id}
                                className="flex items-center justify-between gap-2 py-1.5 text-[11px]"
                              >
                                <div className="flex min-w-0 items-center gap-2">
                                  <PlayerAvatar name={p.name} role={p.role} size={24} />
                                  <div className="min-w-0 truncate">
                                    <span className="font-medium text-white">{p.name}</span>
                                    <span className="ml-1.5 text-[#9FB4E8]">
                                      {p.role} · {p.isOverseas ? 'OS' : 'IND'} · OVR {p.rating}
                                    </span>
                                  </div>
                                </div>
                                <div className="shrink-0 font-mono tabular-nums">
                                  {p.status === 'RETAINED' ? (
                                    <span className="text-[#93C5FD]">Retained</span>
                                  ) : (
                                    <span className="text-[#FFD166]">
                                      {formatCr(p.basePriceCr)}
                                    </span>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })()}

        {/* Bottom Host Bar */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-lg border border-[#F4B400]/30 bg-[#0A1D56]/92 p-5">
          {isHost ? (
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-1 rounded border border-white/15 bg-[#06123B] p-1">
                <button
                  onClick={() => onSetOptions({ mode: 'CLASSIC_RETENTIONS' })}
                  className={`rounded px-3 py-1.5 text-xs font-medium transition-colors ${
                    snapshot.mode === 'CLASSIC_RETENTIONS'
                      ? 'bg-[#F4B400] text-[#06123B]'
                      : 'text-[#DCE6FF] hover:text-white'
                  }`}
                >
                  Retentions &amp; RTM
                </button>
                <button
                  onClick={() => onSetOptions({ mode: 'OPEN_MEGA' })}
                  className={`rounded px-3 py-1.5 text-xs font-medium transition-colors ${
                    snapshot.mode === 'OPEN_MEGA'
                      ? 'bg-[#F4B400] text-[#06123B]'
                      : 'text-[#DCE6FF] hover:text-white'
                  }`}
                >
                  Open Mega Pool
                </button>
              </div>

              <span className="text-xs text-[#C3D2F6]">
                Only the {connectedCount} joined {connectedCount === 1 ? 'franchise' : 'franchises'} will play
              </span>
            </div>
          ) : (
            <div className="text-sm text-[#DCE6FF]">
              Waiting for the host to start with the {connectedCount} joined friends…
            </div>
          )}

          {isHost && (
            <button
              onClick={onStartAuction}
              className={`whitespace-nowrap rounded-md px-8 py-3 text-sm font-semibold transition-colors ${
                hasEnoughPlayers
                  ? 'bg-[#F4B400] text-[#06123B] hover:bg-[#FFD166]'
                  : 'border border-[#F43F5E]/60 bg-[#F43F5E]/20 text-[#FFE4E6] hover:bg-[#F43F5E]/30'
              }`}
            >
              {hasEnoughPlayers
                ? `Start Auction (${connectedCount} Friends)`
                : 'Start Auction (Need 2+ Friends)'}
            </button>
          )}
        </div>
      </div>
      <IplRulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} />
    </div>
  );
}
