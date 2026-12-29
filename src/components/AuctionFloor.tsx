import { useState, useRef, useEffect } from 'react';
import {
  BookOpen,
  FastForward,
  Pause,
  Volume2,
  VolumeX,
  Flag,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  SkipForward,
  Gavel,
  Copy,
  Check,
  Send,
  Lock,
  Play,
} from 'lucide-react';
import {
  AUCTION_SETS,
  AuctionSetId,
  BidEvent,
  LotPhase,
  OVERSEAS_MAX,
  PendingRtmState,
  Player,
  SQUAD_MAX,
  SQUAD_MIN,
  TeamId,
  TeamState,
  XI_OVERSEAS_MAX,
} from '../types';
import type {
  AuctionSlotSummary,
  ChatMessage,
  RoomParticipant,
} from '../shared/multiplayerTypes';
import { TEAM_MAP } from '../data/teams';
import {
  canTeamBid,
  formatCr,
  getMaxLegalBid,
  getNextBidAmount,
  getNextBidIncrement,
  getSquadCounts,
  roundCr,
} from '../engine/auctionEngine';
import { TeamCrest } from './TeamCrest';
import { PlayerAvatar, PlayerPortrait } from './PlayerPortrait';
import { IplRulesModal } from './IplRulesModal';

interface AuctionFloorProps {
  teams: TeamState[];
  userTeamId: TeamId;
  currentPlayer: Player | null;
  lotNumber: number;
  totalLots: number;
  upcomingPlayers: Player[];
  unsoldPlayers: Player[];
  phase: LotPhase;
  currentBidCr: number;
  hasBids: boolean;
  highestBidderId: TeamId | null;
  auctioneerCall: string;
  timerRatio: number;
  pendingRtm: PendingRtmState | null;
  bidLog: BidEvent[];
  speed: 1 | 2 | 3;
  muted: boolean;
  userPassedLot: boolean;
  gavelAnimKey: number;
  bidFlashKey: number;
  onUserBid: (jumpAmountCr?: number) => void;
  onUserPass: () => void;
  onChangeSpeed: (s: 1 | 2 | 3) => void;
  onToggleMute: () => void;
  onPause: () => void;
  onFinishAuction: () => void;
  onNextLotNow: () => void;
  onRtmDecision: (useRtm: boolean) => void;
  onRtmCounterSubmit: (finalBidCr: number) => void;
  onRtmConfirmDecision: (match: boolean) => void;
  onRunUnsoldRound: () => void;
  isUnsoldRound: boolean;
  roomCode: string;
  isHost: boolean;
  participants: RoomParticipant[];
  chat: ChatMessage[];
  onSendChat: (text: string) => void;
  /** Host-only auction slot summaries (undefined for non-host friends) */
  slots?: AuctionSlotSummary[];
  onJumpToSlot?: (setId: AuctionSetId) => void;
}

type SideTab = 'SQUAD' | 'TEAMS' | 'UPCOMING' | 'FEED' | 'CHAT' | 'SLOTS';

const ROLE_LABELS: Record<Player['role'], string> = {
  BAT: 'Batter',
  BOWL: 'Bowler',
  AR: 'All-Rounder',
  WK: 'Wicketkeeper',
};

export function AuctionFloor({
  teams,
  userTeamId,
  currentPlayer,
  lotNumber,
  totalLots,
  upcomingPlayers,
  unsoldPlayers,
  phase,
  currentBidCr,
  hasBids,
  highestBidderId,
  auctioneerCall,
  timerRatio,
  pendingRtm,
  bidLog,
  speed,
  muted,
  userPassedLot,
  gavelAnimKey,
  bidFlashKey,
  onUserBid,
  onUserPass,
  onChangeSpeed,
  onToggleMute,
  onPause,
  onFinishAuction,
  onNextLotNow,
  onRtmDecision,
  onRtmCounterSubmit,
  onRtmConfirmDecision,
  onRunUnsoldRound,
  isUnsoldRound,
  roomCode,
  isHost,
  participants,
  chat,
  onSendChat,
  slots,
  onJumpToSlot,
}: AuctionFloorProps) {
  const [sideTab, setSideTab] = useState<SideTab>('SQUAD');
  const [expandedTeamId, setExpandedTeamId] = useState<TeamId | null>(null);
  const [expandedSlotId, setExpandedSlotId] = useState<AuctionSetId | null>(null);
  const [stageBgFailed, setStageBgFailed] = useState(false);
  const [gavelImgFailed, setGavelImgFailed] = useState(false);
  const [counterDraft, setCounterDraft] = useState<number>(0);
  const [copiedCode, setCopiedCode] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [rulesOpen, setRulesOpen] = useState(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (sideTab === 'CHAT') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [chat.length, sideTab]);

  const userTeam = teams.find((t) => t.id === userTeamId) ?? teams[0];
  const userCounts = getSquadCounts(userTeam);
  const setMeta = currentPlayer
    ? AUCTION_SETS.find((s) => s.id === currentPlayer.setId)
    : undefined;

  const nextBidCr = currentPlayer
    ? getNextBidAmount(currentBidCr, hasBids, currentPlayer.basePriceCr)
    : 0;
  const incrementCr = getNextBidIncrement(hasBids ? currentBidCr : currentPlayer?.basePriceCr ?? 0);
  const bidCheck = currentPlayer
    ? canTeamBid(userTeam, currentPlayer, nextBidCr)
    : { allowed: false, reason: 'No active lot' };
  const isUserLeading = highestBidderId === userTeamId && hasBids;
  const canJumpOneCr =
    currentPlayer !== null &&
    phase === 'BIDDING' &&
    !userPassedLot &&
    !isUserLeading &&
    canTeamBid(userTeam, currentPlayer, roundCr(nextBidCr + 0.75)).allowed;

  const effectiveCounterMin = pendingRtm ? pendingRtm.originalBidCr : 0;
  const effectiveCounterMax = getMaxLegalBid(userTeam);
  const activeCounterVal = Math.min(
    effectiveCounterMax,
    Math.max(effectiveCounterMin, counterDraft >= effectiveCounterMin ? counterDraft : effectiveCounterMin)
  );

  const bidButtonDisabled =
    !currentPlayer ||
    phase !== 'BIDDING' ||
    isUserLeading ||
    userPassedLot ||
    !bidCheck.allowed;

  const handleCopyInvite = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(roomCode);
      } else {
        throw new Error('no clipboard');
      }
    } catch {
      const ta = document.createElement('textarea');
      ta.value = roomCode;
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
      } catch {
        // ignore
      }
      document.body.removeChild(ta);
    }
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1600);
  };

  const handleChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = chatInput.trim();
    if (!trimmed) return;
    onSendChat(trimmed);
    setChatInput('');
  };

  // Match paddle strip grid neatly to the exact number of joined friends
  const paddleGridCols =
    teams.length <= 2
      ? 'grid-cols-2'
      : teams.length === 3
      ? 'grid-cols-2 sm:grid-cols-3'
      : teams.length === 4
      ? 'grid-cols-2 sm:grid-cols-4'
      : 'grid-cols-2 sm:grid-cols-5';

  const showHostSlots = isHost && Boolean(slots && slots.length > 0);
  const activeSideTab: SideTab = sideTab === 'SLOTS' && !showHostSlots ? 'SQUAD' : sideTab;

  const tabs: [SideTab, string][] = [
    ['SQUAD', `Squad (${userCounts.total})`],
    ['TEAMS', `Teams (${teams.length})`],
    ...(showHostSlots ? ([['SLOTS', 'Slots']] as [SideTab, string][]) : []),
    ['UPCOMING', 'Queue'],
    ['FEED', 'Log'],
    ['CHAT', 'Chat'],
  ];

  // Dynamic franchise accent color based on highest bidder or player's previous team
  const spotlightTeamId =
    hasBids && highestBidderId ? highestBidderId : currentPlayer?.prevTeam ?? null;
  const spotlightColor = spotlightTeamId ? TEAM_MAP[spotlightTeamId].primaryColor : '#F4B400';

  return (
    <div className="relative flex h-screen w-screen flex-col overflow-hidden bg-[#06123B] text-[#F4F7FF]">
      {/* Subtle IPL Royal-Blue Broadcast Stadium Background */}
      {!stageBgFailed && (
        <img
          src="/src/assets/images/ipl_broadcast_backdrop_1798520671269.jpg"
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setStageBgFailed(true)}
          className="pointer-events-none fixed inset-0 h-full w-full object-cover opacity-35"
        />
      )}

      {/* Top Broadcast Bar */}
      <header className="relative z-10 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-[#F4B400]/30 bg-[#081748]/95 px-5">
        <div className="flex min-w-0 items-center gap-3.5">
          <TeamCrest teamId={userTeamId} size={38} />
          <div className="min-w-0">
            <div className="flex items-center gap-2 truncate text-sm font-semibold text-white">
              <span className="truncate">{userTeam.name}</span>
              <button
                onClick={handleCopyInvite}
                className="hidden shrink-0 items-center gap-1 rounded border border-[#F4B400]/45 bg-[#F4B400]/12 px-2 py-0.5 font-mono text-[11px] font-semibold text-[#FFD166] transition-colors hover:bg-[#F4B400]/22 sm:flex"
                title="Copy invite code"
              >
                <span>{roomCode}</span>
                {copiedCode ? <Check className="h-3 w-3 text-[#34D399]" /> : <Copy className="h-3 w-3" />}
              </button>
            </div>
            <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums text-[#DCE6FF]">
              <span className="font-semibold text-[#FFD166]">{formatCr(userTeam.purseCr)}</span>
              <span aria-hidden="true" className="text-white/30">·</span>
              <span>{userCounts.total}/{SQUAD_MAX} Squad</span>
              <span aria-hidden="true" className="text-white/30">·</span>
              <span>{userCounts.overseas}/{OVERSEAS_MAX} OS</span>
              {userTeam.rtmRemaining > 0 && (
                <>
                  <span aria-hidden="true" className="text-white/30">·</span>
                  <span className="text-[#93C5FD]">{userTeam.rtmRemaining} RTM</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="hidden text-center md:block">
          <div
            className="text-lg font-bold tracking-wide text-white"
            style={{ fontFamily: 'Barlow Condensed, sans-serif' }}
          >
            {isUnsoldRound ? 'Accelerated Unsold Round' : setMeta?.title ?? 'IPL Mega Auction'}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-[#C3D2F6]">
            Lot {Math.min(lotNumber, totalLots)} of {totalLots} · {teams.length} Friends Live
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {isHost && (
            <div className="hidden items-center rounded border border-white/15 bg-[#06123B] p-0.5 sm:flex">
              {([1, 2, 3] as const).map((s) => (
                <button
                  key={s}
                  onClick={() => onChangeSpeed(s)}
                  className={`rounded px-2.5 py-1 text-[11px] font-mono font-medium transition-colors ${
                    speed === s
                      ? 'bg-[#F4B400] text-[#06123B]'
                      : 'text-[#C3D2F6] hover:text-white'
                  }`}
                >
                  {s}×
                </button>
              ))}
            </div>
          )}

          <button
            onClick={() => setRulesOpen(true)}
            className="flex h-9 items-center gap-1.5 whitespace-nowrap shrink-0 rounded border border-[#F4B400]/40 bg-[#F4B400]/12 px-2.5 text-xs font-medium text-[#FFD166] transition-colors hover:border-[#F4B400] hover:bg-[#F4B400]/22"
            aria-label="View IPL auction rules"
          >
            <BookOpen className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Rules</span>
          </button>

          <button
            onClick={onToggleMute}
            className="flex h-9 w-9 items-center justify-center rounded border border-white/20 bg-white/8 text-[#DCE6FF] transition-colors hover:border-[#F4B400] hover:text-white"
            aria-label={muted ? 'Unmute sound' : 'Mute sound'}
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>

          {isHost && (
            <>
              <button
                onClick={onPause}
                className="flex h-9 w-9 items-center justify-center rounded border border-white/20 bg-white/8 text-[#DCE6FF] transition-colors hover:border-[#F4B400] hover:text-white"
                aria-label="Pause auction"
              >
                <Pause className="h-4 w-4" />
              </button>

              <button
                onClick={onFinishAuction}
                className="flex h-9 items-center gap-1.5 rounded border border-white/20 bg-white/8 px-3 text-xs font-medium text-white transition-colors hover:border-[#F4B400] hover:text-[#FFD166] whitespace-nowrap shrink-0"
              >
                <Flag className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">End &amp; Review</span>
              </button>
            </>
          )}
        </div>
      </header>

      {/* Main Split Workspace */}
      <div className="relative z-10 flex min-h-0 flex-1 flex-col lg:flex-row">
        <main className="flex min-h-0 flex-1 flex-col justify-between overflow-y-auto p-4 lg:p-5 auction-scroll">
          {currentPlayer ? (
            <div className="flex flex-1 flex-col justify-between gap-4">
              {/* Spotlight Player Portrait, Full Details & Podium Card */}
              <section
                className="relative overflow-hidden rounded-xl border bg-[#0A1D56]/94 shadow-2xl transition-colors duration-200"
                style={{
                  borderColor: `${spotlightColor}66`,
                  backgroundImage: `radial-gradient(circle at 16% 24%, ${spotlightColor}24 0%, transparent 48%), linear-gradient(125deg, rgba(10,29,86,0.96) 0%, rgba(16,42,120,0.9) 55%, rgba(6,18,59,0.97) 100%)`,
                }}
              >
                {/* Top Championship Gold & Franchise Hairline */}
                <div
                  className="h-1 w-full"
                  style={{
                    background: `linear-gradient(90deg, ${spotlightColor} 0%, #F4B400 55%, transparent 100%)`,
                  }}
                />
                {phase === 'SOLD' && highestBidderId && (
                  <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-[#06123B]/50">
                    <div className="animate-stamp flex flex-col items-center rounded-md border-4 border-[#34D399] bg-[#06123B]/95 px-10 py-5 text-center shadow-2xl">
                      <span
                        className="text-6xl font-bold tracking-widest text-[#34D399]"
                        style={{ fontFamily: 'Barlow Condensed, sans-serif' }}
                      >
                        SOLD
                      </span>
                      <div className="mt-1 flex items-center gap-2 text-sm font-medium text-white">
                        <TeamCrest teamId={highestBidderId} size={24} />
                        <span>{TEAM_MAP[highestBidderId].name}</span>
                        <span className="text-white/30">·</span>
                        <span className="font-mono font-semibold text-[#FFD166]">
                          {formatCr(currentBidCr)}
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                {phase === 'UNSOLD' && (
                  <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-[#06123B]/50">
                    <div className="animate-stamp flex flex-col items-center rounded-md border-4 border-[#F43F5E] bg-[#06123B]/95 px-10 py-5 text-center shadow-2xl">
                      <span
                        className="text-6xl font-bold tracking-widest text-[#FDA4AF]"
                        style={{ fontFamily: 'Barlow Condensed, sans-serif' }}
                      >
                        UNSOLD
                      </span>
                      <span className="mt-1 text-xs text-[#DCE6FF]">
                        Moves to accelerated round
                      </span>
                    </div>
                  </div>
                )}

                <div className="relative z-10 grid grid-cols-1 gap-5 p-5 xl:grid-cols-12 xl:items-center">
                  {/* Left: Player Studio Portrait + Full Profile Details */}
                  <div className="flex flex-col gap-5 sm:flex-row sm:items-start xl:col-span-8">
                    <div className="mx-auto w-32 shrink-0 sm:mx-0 sm:w-40">
                      <PlayerPortrait
                        key={currentPlayer.id}
                        player={currentPlayer}
                        accentTeamId={spotlightTeamId}
                      />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#FFD166]">
                        <span className="font-mono font-semibold">LOT #{lotNumber}</span>
                        {setMeta && (
                          <>
                            <span aria-hidden="true" className="text-white/30">·</span>
                            <span className="font-mono text-[#93C5FD]">{setMeta.id}</span>
                          </>
                        )}
                        <span aria-hidden="true" className="text-white/30">·</span>
                        <span>{currentPlayer.capped ? 'Capped' : 'Uncapped'}</span>
                        <span aria-hidden="true" className="text-white/30">·</span>
                        <span>{currentPlayer.country}{currentPlayer.isOverseas ? ' (OS)' : ''}</span>
                        <span aria-hidden="true" className="text-white/30">·</span>
                        <span>Age {currentPlayer.age}</span>
                      </div>

                      <h2
                        className="mt-1.5 text-4xl font-bold leading-none tracking-tight text-white sm:text-5xl"
                        style={{ fontFamily: 'Barlow Condensed, sans-serif', textWrap: 'balance' }}
                      >
                        {currentPlayer.name}
                      </h2>

                      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-[#DCE6FF] sm:text-sm">
                        <span className="font-semibold text-white">{ROLE_LABELS[currentPlayer.role]}</span>
                        <span aria-hidden="true" className="text-white/30">·</span>
                        <span>{currentPlayer.subRole}</span>
                        <span aria-hidden="true" className="text-white/30">·</span>
                        <span>{currentPlayer.battingStyle}</span>
                        {currentPlayer.bowlingStyle !== 'None' && (
                          <>
                            <span aria-hidden="true" className="text-white/30">·</span>
                            <span>{currentPlayer.bowlingStyle}</span>
                          </>
                        )}
                      </div>

                      <p className="mt-2.5 max-w-xl text-xs leading-relaxed text-[#C3D2F6] sm:text-sm">
                        {currentPlayer.highlight}
                      </p>

                      {/* Detailed IPL Stats Grid */}
                      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-white/12 pt-3.5">
                        <div>
                          <div className="text-[10px] text-[#B2C4F0]">Matches</div>
                          <div className="font-mono text-base font-semibold tabular-nums text-white sm:text-lg">
                            {currentPlayer.stats.matches}
                          </div>
                        </div>
                        {currentPlayer.stats.runs !== undefined && (
                          <div>
                            <div className="text-[10px] text-[#B2C4F0]">Runs</div>
                            <div className="font-mono text-base font-semibold tabular-nums text-white sm:text-lg">
                              {currentPlayer.stats.runs.toLocaleString()}
                            </div>
                          </div>
                        )}
                        {currentPlayer.stats.strikeRate !== undefined && (
                          <div>
                            <div className="text-[10px] text-[#B2C4F0]">Strike Rate</div>
                            <div className="font-mono text-base font-semibold tabular-nums text-white sm:text-lg">
                              {currentPlayer.stats.strikeRate}
                            </div>
                          </div>
                        )}
                        {currentPlayer.stats.average !== undefined && (
                          <div>
                            <div className="text-[10px] text-[#B2C4F0]">Average</div>
                            <div className="font-mono text-base font-semibold tabular-nums text-white sm:text-lg">
                              {currentPlayer.stats.average}
                            </div>
                          </div>
                        )}
                        {currentPlayer.stats.wickets !== undefined && (
                          <div>
                            <div className="text-[10px] text-[#B2C4F0]">Wickets</div>
                            <div className="font-mono text-base font-semibold tabular-nums text-white sm:text-lg">
                              {currentPlayer.stats.wickets}
                            </div>
                          </div>
                        )}
                        {currentPlayer.stats.economy !== undefined && (
                          <div>
                            <div className="text-[10px] text-[#B2C4F0]">Economy</div>
                            <div className="font-mono text-base font-semibold tabular-nums text-white sm:text-lg">
                              {currentPlayer.stats.economy}
                            </div>
                          </div>
                        )}
                        <div className="border-l border-white/15 pl-5">
                          <div className="text-[10px] text-[#B2C4F0]">Base Price</div>
                          <div className="font-mono text-base font-semibold tabular-nums text-[#FFD166] sm:text-lg">
                            {formatCr(currentPlayer.basePriceCr)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-[#B2C4F0]">Rating</div>
                          <div className="font-mono text-base font-semibold tabular-nums text-white sm:text-lg">
                            {currentPlayer.rating}
                          </div>
                        </div>
                      </div>

                      {currentPlayer.prevTeam && (
                        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-[#C3D2F6]">
                          <span>Previous franchise:</span>
                          <TeamCrest teamId={currentPlayer.prevTeam} size={20} />
                          <span className="font-medium text-white">
                            {TEAM_MAP[currentPlayer.prevTeam].name}
                          </span>
                          {teams.find((t) => t.id === currentPlayer.prevTeam)?.rtmRemaining ? (
                            <span className="text-[#93C5FD]">· RTM Eligible</span>
                          ) : null}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Right: Podium Bid Readout & Gavel */}
                  <div
                    className="flex flex-col items-center rounded-lg border bg-[#06123B]/88 p-5 text-center xl:col-span-4"
                    style={{ borderColor: `${spotlightColor}55` }}
                  >
                    <div className="flex items-center gap-3">
                      <div
                        key={gavelAnimKey}
                        className={`h-12 w-12 overflow-hidden rounded-full border border-[#F4B400]/50 ${
                          gavelAnimKey > 0 ? 'animate-gavel' : ''
                        }`}
                      >
                        {!gavelImgFailed ? (
                          <img
                            src="/src/assets/images/auction_gavel_spotlight_1798519139154.jpg"
                            alt="Auction gavel"
                            referrerPolicy="no-referrer"
                            onError={() => setGavelImgFailed(true)}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center bg-[#0F276E] text-[#F4B400]">
                            <Gavel className="h-5 w-5" />
                          </div>
                        )}
                      </div>
                      <div className="text-left">
                        <div className="text-[11px] font-medium text-[#B2C4F0]">
                          {hasBids ? 'Current Highest Bid' : 'Opening Base Price'}
                        </div>
                        <div
                          key={bidFlashKey}
                          className="animate-bid-pop font-mono text-3xl font-semibold tabular-nums text-[#FFD166] sm:text-4xl"
                        >
                          {formatCr(hasBids ? currentBidCr : currentPlayer.basePriceCr)}
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 flex min-h-[44px] w-full items-center justify-center gap-2.5 rounded border border-white/15 bg-white/6 px-3 py-2">
                      {highestBidderId && hasBids ? (
                        <>
                          <TeamCrest teamId={highestBidderId} size={26} />
                          <span className="text-sm font-semibold text-white">
                            {TEAM_MAP[highestBidderId].name}
                          </span>
                          {highestBidderId === userTeamId && (
                            <span className="text-xs font-medium text-[#34D399]">· You</span>
                          )}
                        </>
                      ) : (
                        <span className="text-xs text-[#C3D2F6]">Waiting for a friend’s opening bid…</span>
                      )}
                    </div>

                    <div className="mt-3 text-sm font-medium text-[#F4F7FF]">
                      {auctioneerCall}
                    </div>

                    <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-white/12">
                      <div
                        className="h-full transition-all duration-100 ease-linear"
                        style={{
                          width: `${Math.max(0, Math.min(100, timerRatio * 100))}%`,
                          backgroundColor:
                            timerRatio < 0.3
                              ? '#F43F5E'
                              : timerRatio < 0.6
                              ? '#F59E0B'
                              : '#F4B400',
                        }}
                      />
                    </div>
                  </div>
                </div>
              </section>

              {/* RTM Decision Panel OR Standard Bid Controls */}
              {phase === 'RTM_OFFER' && pendingRtm && pendingRtm.rtmTeamId === userTeamId ? (
                <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#60A5FA]/70 bg-[#0D2B72] p-5">
                  <div>
                    <div className="text-xs font-semibold text-[#93C5FD]">
                      Right-To-Match Opportunity · {userTeam.rtmRemaining} RTM Left
                    </div>
                    <div className="mt-1 text-base font-semibold text-white">
                      {TEAM_MAP[pendingRtm.winningTeamId].name} won the bid at{' '}
                      <span className="font-mono text-[#FFD166]">
                        {formatCr(pendingRtm.originalBidCr)}
                      </span>
                      . Exercise RTM?
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      onClick={() => onRtmDecision(false)}
                      className="rounded-md border border-white/25 bg-white/8 px-5 py-3 text-sm font-medium text-white transition-colors hover:bg-white/15"
                    >
                      Decline RTM
                    </button>
                    <button
                      onClick={() => onRtmDecision(true)}
                      className="rounded-md bg-[#F4B400] px-6 py-3 text-sm font-semibold text-[#06123B] transition-colors hover:bg-[#FFD166]"
                    >
                      Use RTM Card
                    </button>
                  </div>
                </section>
              ) : phase === 'RTM_COUNTER' && pendingRtm && pendingRtm.winningTeamId === userTeamId ? (
                <section className="flex flex-col gap-4 rounded-xl border border-[#F4B400]/70 bg-[#1B2549] p-5 md:flex-row md:items-center md:justify-between">
                  <div>
                    <div className="text-xs font-semibold text-[#FFD166]">RTM Counter-Bid Rule</div>
                    <div className="mt-1 text-base font-semibold text-white">
                      {TEAM_MAP[pendingRtm.rtmTeamId].name} exercised RTM on {currentPlayer.name}!
                    </div>
                    <div className="mt-0.5 text-xs text-[#DCE6FF]">
                      Submit your final one-time hike. Max legal: {formatCr(effectiveCounterMax)}.
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    {[0, 0.5, 1, 2].map((add) => {
                      const val = roundCr(pendingRtm.originalBidCr + add);
                      if (val > effectiveCounterMax) return null;
                      return (
                        <button
                          key={add}
                          onClick={() => setCounterDraft(val)}
                          className={`rounded border px-3 py-2 font-mono text-xs font-medium transition-colors ${
                            activeCounterVal === val
                              ? 'border-[#F4B400] bg-[#F4B400] text-[#06123B]'
                              : 'border-white/20 bg-white/8 text-white hover:border-white/40'
                          }`}
                        >
                          {add === 0 ? 'Hold' : `+${formatCr(add)}`}
                        </button>
                      );
                    })}
                    <button
                      onClick={() => {
                        onRtmCounterSubmit(activeCounterVal);
                        setCounterDraft(0);
                      }}
                      className="rounded-md bg-[#F4B400] px-5 py-2.5 text-sm font-semibold text-[#06123B] transition-colors hover:bg-[#FFD166]"
                    >
                      Set Final {formatCr(activeCounterVal)}
                    </button>
                  </div>
                </section>
              ) : phase === 'RTM_CONFIRM' && pendingRtm && pendingRtm.rtmTeamId === userTeamId ? (
                <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#60A5FA]/70 bg-[#0D2B72] p-5">
                  <div>
                    <div className="text-xs font-semibold text-[#93C5FD]">Final RTM Match Decision</div>
                    <div className="mt-1 text-base font-semibold text-white">
                      {TEAM_MAP[pendingRtm.winningTeamId].name} hiked the final bid to{' '}
                      <span className="font-mono text-[#FFD166]">
                        {formatCr(pendingRtm.counterBidCr)}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      onClick={() => onRtmConfirmDecision(false)}
                      className="rounded-md border border-white/25 bg-white/8 px-5 py-3 text-sm font-medium text-white transition-colors hover:bg-white/15"
                    >
                      Walk Away
                    </button>
                    <button
                      onClick={() => onRtmConfirmDecision(true)}
                      disabled={!canTeamBid(userTeam, currentPlayer, pendingRtm.counterBidCr).allowed}
                      className="rounded-md bg-[#34D399] px-6 py-3 text-sm font-semibold text-[#06123B] transition-colors hover:bg-[#6EE7B7] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Match {formatCr(pendingRtm.counterBidCr)}
                    </button>
                  </div>
                </section>
              ) : (
                <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/15 bg-[#0A1D56]/92 p-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      onClick={() => onUserBid(0)}
                      disabled={bidButtonDisabled}
                      className="flex items-center gap-3 rounded-md bg-[#F4B400] px-7 py-3.5 text-sm font-semibold text-[#06123B] transition-colors hover:bg-[#FFD166] disabled:cursor-not-allowed disabled:bg-white/12 disabled:text-[#8DA2D4]"
                    >
                      <span>
                        {isUserLeading
                          ? 'You Hold Highest Bid'
                          : userPassedLot
                          ? 'Passed This Lot'
                          : !bidCheck.allowed
                          ? bidCheck.reason
                          : hasBids
                          ? `Bid ${formatCr(nextBidCr)}`
                          : `Open at ${formatCr(nextBidCr)}`}
                      </span>
                      {!bidButtonDisabled && (
                        <span className="font-mono text-xs opacity-75">
                          +{formatCr(hasBids ? incrementCr : 0)}
                        </span>
                      )}
                    </button>

                    {canJumpOneCr && (
                      <button
                        onClick={() => onUserBid(0.75)}
                        className="rounded-md border border-[#F4B400]/50 bg-[#F4B400]/15 px-4 py-3.5 text-xs font-semibold text-[#FFD166] transition-colors hover:bg-[#F4B400]/25"
                      >
                        Jump {formatCr(roundCr(nextBidCr + 0.75))}
                      </button>
                    )}

                    {phase === 'BIDDING' && !userPassedLot && !isUserLeading && (
                      <button
                        onClick={onUserPass}
                        className="flex items-center gap-1.5 rounded-md border border-white/20 bg-white/8 px-4 py-3.5 text-xs font-medium text-white transition-colors hover:border-white/35"
                      >
                        <SkipForward className="h-3.5 w-3.5" />
                        <span>Pass Lot (P)</span>
                      </button>
                    )}

                    {(phase === 'SOLD' || phase === 'UNSOLD') && isHost && (
                      <button
                        onClick={onNextLotNow}
                        className="flex items-center gap-1.5 rounded-md bg-white/15 px-5 py-3.5 text-xs font-semibold text-white transition-colors hover:bg-white/25"
                      >
                        <span>Next Lot</span>
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    )}
                  </div>

                  <div className="text-xs font-mono text-[#C3D2F6]">
                    {phase === 'BIDDING' ? (
                      <span>
                        Max legal bid: <strong className="text-white">{formatCr(getMaxLegalBid(userTeam))}</strong>
                      </span>
                    ) : phase === 'RTM_OFFER' || phase === 'RTM_COUNTER' || phase === 'RTM_CONFIRM' ? (
                      <span className="text-[#93C5FD]">Waiting for Right-To-Match decision…</span>
                    ) : (
                      <span>Space Bid · P Pass · M Mute</span>
                    )}
                  </div>
                </section>
              )}

              {/* Friends-Only Live Paddle Strip (NO bots — exact joined count) */}
              <section>
                <div className="mb-2 flex items-center justify-between text-[11px] text-[#C3D2F6]">
                  <span>Competing Friends ({teams.length} {teams.length === 1 ? 'Team' : 'Teams'} · No Bots)</span>
                  <span>
                    Slab: &lt;1Cr (+5L) · 1–2Cr (+10L) · 2–5Cr (+20L) · 5Cr+ (+25L)
                  </span>
                </div>
                <div className={`grid gap-2.5 ${paddleGridCols}`}>
                  {teams.map((t) => {
                    const c = getSquadCounts(t);
                    const isLeading = hasBids && highestBidderId === t.id;
                    const isMine = t.id === userTeamId;
                    const owner = participants.find((p) => p.teamId === t.id);
                    return (
                      <button
                        key={t.id}
                        onClick={() => {
                          setSideTab('TEAMS');
                          setExpandedTeamId(t.id);
                        }}
                        className={`flex items-center gap-3 rounded-lg border px-3.5 py-2.5 text-left transition-all ${
                          isLeading
                            ? 'border-[#F4B400] bg-[#16368F] shadow-[0_0_0_1px_rgba(244,180,0,0.45)]'
                            : isMine
                            ? 'border-white/35 bg-[#0D256B]'
                            : 'border-white/15 bg-[#081748]/90 hover:border-white/30'
                        }`}
                      >
                        <TeamCrest teamId={t.id} size={32} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className="truncate text-xs font-semibold text-white">
                              {t.id}
                              {owner && (
                                <span className={`ml-1.5 font-normal text-[11px] ${isMine ? 'text-[#FFD166]' : 'text-[#34D399]'}`}>
                                  · {isMine ? 'You' : owner.name}
                                </span>
                              )}
                            </span>
                            <span className="font-mono text-[10px] tabular-nums text-[#C3D2F6]">
                              {c.total}/{SQUAD_MAX}
                            </span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="font-mono text-xs font-semibold tabular-nums text-[#FFD166]">
                              {formatCr(t.purseCr)}
                            </span>
                            {owner?.passedCurrentLot && phase === 'BIDDING' && (
                              <span className="text-[10px] text-[#FDA4AF]">Passed</span>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            </div>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-[#F4B400]/30 bg-[#0A1D56]/92 p-10 text-center">
              <h2
                className="text-4xl font-bold text-white"
                style={{ fontFamily: 'Barlow Condensed, sans-serif' }}
              >
                All Scheduled Lots Complete
              </h2>
              <p className="mt-2 max-w-md text-sm text-[#C3D2F6]">
                {unsoldPlayers.length > 0 && !isUnsoldRound
                  ? `${unsoldPlayers.length} players went unsold. ${isHost ? 'Run the Accelerated Unsold Round to finalize squads, or view the final report.' : 'Waiting for the host to start the unsold round or finish.'}`
                  : 'Every player has gone under the hammer. View squad grades and best Playing XIs.'}
              </p>
              {isHost && (
                <div className="mt-6 flex items-center gap-3">
                  {unsoldPlayers.length > 0 && !isUnsoldRound && (
                    <button
                      onClick={onRunUnsoldRound}
                      className="flex items-center gap-2 rounded-md border border-[#F4B400]/55 bg-[#F4B400]/15 px-6 py-3 text-sm font-semibold text-[#FFD166] transition-colors hover:bg-[#F4B400]/25"
                    >
                      <FastForward className="h-4 w-4" />
                      <span>Run Unsold Round ({unsoldPlayers.length})</span>
                    </button>
                  )}
                  <button
                    onClick={onFinishAuction}
                    className="rounded-md bg-[#F4B400] px-7 py-3 text-sm font-semibold text-[#06123B] transition-colors hover:bg-[#FFD166]"
                  >
                    View Final Report
                  </button>
                </div>
              )}
            </div>
          )}
        </main>

        {/* Right Tactical Panel */}
        <aside className="flex h-72 w-full shrink-0 flex-col border-t border-white/15 bg-[#081748]/95 lg:h-full lg:w-[396px] lg:border-t-0 lg:border-l">
          <div
            className={`grid shrink-0 border-b border-white/12 bg-[#06123B] p-1 ${
              showHostSlots ? 'grid-cols-6' : 'grid-cols-5'
            }`}
          >
            {tabs.map(([id, label]) => (
              <button
                key={id}
                onClick={() => setSideTab(id)}
                className={`whitespace-nowrap rounded py-2 text-[10px] font-medium transition-colors ${
                  activeSideTab === id
                    ? 'bg-[#143082] text-[#FFD166]'
                    : 'text-[#B2C4F0] hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            {activeSideTab === 'CHAT' ? (
              <div className="flex min-h-0 flex-1 flex-col">
                <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3 auction-scroll">
                  {chat.length === 0 ? (
                    <div className="py-10 text-center text-xs text-[#B2C4F0]">
                      Invite code <span className="font-mono text-[#FFD166]">{roomCode}</span>. Chat live with your friends!
                    </div>
                  ) : (
                    chat.map((m) => (
                      <div
                        key={m.id}
                        className="rounded-md border border-white/10 bg-[#0A1D56]/80 px-3 py-2 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <TeamCrest teamId={m.teamId} size={15} />
                            <span className="font-semibold text-[#FFD166]">{m.senderName}</span>
                          </div>
                          <span className="font-mono text-[10px] text-[#9FB4E8]">{m.teamId}</span>
                        </div>
                        <div className="mt-1 break-words text-white">{m.text}</div>
                      </div>
                    ))
                  )}
                  <div ref={chatEndRef} />
                </div>
                <form
                  onSubmit={handleChatSubmit}
                  className="flex shrink-0 items-center gap-2 border-t border-white/12 bg-[#06123B] p-2.5"
                >
                  <input
                    type="text"
                    maxLength={180}
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Message friends…"
                    className="min-w-0 flex-1 rounded border border-white/20 bg-[#0A1D56] px-3 py-2 text-xs text-white placeholder:text-[#7E96CA] focus:border-[#F4B400] focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-[#F4B400] text-[#06123B] transition-colors hover:bg-[#FFD166]"
                    aria-label="Send message"
                  >
                    <Send className="h-3.5 w-3.5" />
                  </button>
                </form>
              </div>
            ) : (
              <div className="min-h-0 flex-1 overflow-y-auto p-4 auction-scroll">
                {activeSideTab === 'SQUAD' && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-4 gap-2 border-b border-white/12 pb-3 text-center">
                      <div>
                        <div className="text-[10px] text-[#B2C4F0]">BAT</div>
                        <div className="font-mono text-base font-semibold tabular-nums text-white">
                          {userCounts.roles.BAT}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-[#B2C4F0]">WK</div>
                        <div className="font-mono text-base font-semibold tabular-nums text-white">
                          {userCounts.roles.WK}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-[#B2C4F0]">AR</div>
                        <div className="font-mono text-base font-semibold tabular-nums text-white">
                          {userCounts.roles.AR}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-[#B2C4F0]">BOWL</div>
                        <div className="font-mono text-base font-semibold tabular-nums text-white">
                          {userCounts.roles.BOWL}
                        </div>
                      </div>
                    </div>

                    <div className="space-y-1.5 rounded-md border border-white/12 bg-[#06123B]/70 px-3 py-2 text-[11px] text-[#C3D2F6]">
                      <div className="flex items-center justify-between">
                        <span>Squad Limit ({SQUAD_MIN}–{SQUAD_MAX})</span>
                        <strong className={`font-mono ${userCounts.total >= SQUAD_MIN ? 'text-[#34D399]' : 'text-[#FFD166]'}`}>
                          {userCounts.total}/{SQUAD_MAX}
                        </strong>
                      </div>
                      <div className="flex items-center justify-between">
                        <span>Overseas in Squad (max {OVERSEAS_MAX})</span>
                        <strong className="font-mono text-white">
                          {userCounts.overseas}/{OVERSEAS_MAX}
                        </strong>
                      </div>
                      <div className="flex items-center justify-between">
                        <span>Playing XI Overseas Cap</span>
                        <strong className="font-mono text-[#93C5FD]">Max {XI_OVERSEAS_MAX}</strong>
                      </div>
                    </div>

                    {userTeam.squad.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-white/20 py-10 text-center text-xs text-[#C3D2F6]">
                        No players signed yet. Raise your paddle when the right star arrives.
                      </div>
                    ) : (
                      <div className="divide-y divide-white/10">
                        {[...userTeam.squad]
                          .sort((a, b) => b.priceCr - a.priceCr)
                          .map((entry) => (
                            <div
                              key={entry.player.id}
                              className="flex items-center justify-between gap-2.5 py-2.5"
                            >
                              <div className="flex min-w-0 items-center gap-2.5">
                                <PlayerAvatar name={entry.player.name} role={entry.player.role} size={30} />
                                <div className="min-w-0">
                                  <div className="truncate text-sm font-medium text-white">
                                    {entry.player.name}
                                    {entry.player.isOverseas && (
                                      <span className="ml-1.5 text-[10px] text-[#93C5FD]">OS</span>
                                    )}
                                  </div>
                                  <div className="text-[11px] text-[#B2C4F0]">
                                    {entry.player.role} · Rating {entry.player.rating} ·{' '}
                                    {entry.acquiredVia === 'RETAINED'
                                      ? 'Retained'
                                      : entry.acquiredVia === 'RTM'
                                      ? 'RTM'
                                      : 'Auction'}
                                  </div>
                                </div>
                              </div>
                              <div className="shrink-0 font-mono text-xs font-semibold tabular-nums text-[#FFD166]">
                                {formatCr(entry.priceCr)}
                              </div>
                            </div>
                          ))}
                      </div>
                    )}
                  </div>
                )}

                {activeSideTab === 'TEAMS' && (
                  <div className="space-y-2">
                    {teams.map((t) => {
                      const c = getSquadCounts(t);
                      const isOpen = expandedTeamId === t.id;
                      const owner = participants.find((p) => p.teamId === t.id);
                      return (
                        <div
                          key={t.id}
                          className="overflow-hidden rounded-lg border border-white/15 bg-[#0A1D56]"
                        >
                          <button
                            onClick={() => setExpandedTeamId(isOpen ? null : t.id)}
                            className="flex w-full items-center justify-between gap-3 p-3 text-left transition-colors hover:bg-white/6"
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              <TeamCrest teamId={t.id} size={28} />
                              <div className="min-w-0">
                                <div className="truncate text-xs font-semibold text-white">
                                  {t.name}
                                  <span className={`ml-1.5 ${t.id === userTeamId ? 'text-[#FFD166]' : 'text-[#34D399]'}`}>
                                    ({t.id === userTeamId ? 'You' : owner?.name ?? 'Friend'})
                                  </span>
                                </div>
                                <div className="font-mono text-[11px] text-[#B2C4F0]">
                                  {c.total}/{SQUAD_MAX} · {c.overseas} OS · {t.rtmRemaining} RTM
                                </div>
                              </div>
                            </div>
                            <div className="shrink-0 font-mono text-xs font-semibold tabular-nums text-[#FFD166]">
                              {formatCr(t.purseCr)}
                            </div>
                          </button>

                          {isOpen && (
                            <div className="border-t border-white/12 bg-[#06123B]/75 px-3 py-2">
                              {t.squad.length === 0 ? (
                                <div className="py-2 text-xs text-[#B2C4F0]">No players yet</div>
                              ) : (
                                <div className="divide-y divide-white/8">
                                  {[...t.squad]
                                    .sort((a, b) => b.priceCr - a.priceCr)
                                    .map((e) => (
                                      <div
                                        key={e.player.id}
                                        className="flex items-center justify-between py-1.5 text-xs"
                                      >
                                        <div className="flex min-w-0 items-center gap-2">
                                          <PlayerAvatar name={e.player.name} role={e.player.role} size={22} />
                                          <span className="truncate text-white">
                                            {e.player.name}{' '}
                                            <span className="text-[#9FB4E8]">({e.player.role})</span>
                                          </span>
                                        </div>
                                        <span className="font-mono tabular-nums text-[#FFD166]">
                                          {formatCr(e.priceCr)}
                                        </span>
                                      </div>
                                    ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {activeSideTab === 'SLOTS' && showHostSlots && slots && (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between border-b border-white/12 pb-2.5">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-[#FFD166]">
                        <Lock className="h-3.5 w-3.5" />
                        <span>Host-Only Slot List</span>
                      </div>
                      <span className="text-[10px] text-[#B2C4F0]">Hidden from friends</span>
                    </div>

                    {slots.map((slot) => {
                      const isExpanded = expandedSlotId === slot.setId;
                      const isCurrentSlot = currentPlayer?.setId === slot.setId;
                      const canCallSlot = slot.enabled && slot.remainingCount > 0 && Boolean(onJumpToSlot);

                      return (
                        <div
                          key={slot.setId}
                          className={`overflow-hidden rounded-lg border transition-colors ${
                            isCurrentSlot
                              ? 'border-[#F4B400] bg-[#122D7A]'
                              : slot.enabled
                              ? 'border-white/15 bg-[#0A1D56]'
                              : 'border-white/10 bg-[#06123B]/75 opacity-60'
                          }`}
                        >
                          <div className="p-3">
                            <div className="flex items-start justify-between gap-2">
                              <button
                                onClick={() =>
                                  setExpandedSlotId(isExpanded ? null : slot.setId)
                                }
                                className="flex min-w-0 flex-1 items-center gap-2 text-left"
                              >
                                <span className="shrink-0 font-mono text-[11px] font-bold text-[#FFD166]">
                                  {slot.setId}
                                </span>
                                <div className="min-w-0 flex-1">
                                  <div className="truncate text-xs font-semibold text-white">
                                    {slot.title}
                                  </div>
                                  <div className="font-mono text-[10px] tabular-nums text-[#B2C4F0]">
                                    {slot.enabled
                                      ? `${slot.remainingCount} left · ${slot.soldCount} sold · ${slot.unsoldCount} unsold`
                                      : 'Skipped for this room'}
                                  </div>
                                </div>
                                {isExpanded ? (
                                  <ChevronUp className="h-3.5 w-3.5 shrink-0 text-[#B2C4F0]" />
                                ) : (
                                  <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#B2C4F0]" />
                                )}
                              </button>

                              {canCallSlot && (
                                <button
                                  onClick={() => onJumpToSlot?.(slot.setId)}
                                  className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded bg-[#F4B400] px-2.5 py-1 text-[10px] font-semibold text-[#06123B] transition-colors hover:bg-[#FFD166]"
                                  title={`Jump directly to ${slot.title}`}
                                >
                                  <Play className="h-2.5 w-2.5 fill-current" />
                                  <span>Call Slot</span>
                                </button>
                              )}
                            </div>
                          </div>

                          {isExpanded && (
                            <div className="max-h-56 divide-y divide-white/8 overflow-y-auto border-t border-white/12 bg-[#06123B]/85 px-3 py-1 auction-scroll">
                              {slot.players.map((p) => (
                                <div
                                  key={p.id}
                                  className="flex items-center justify-between gap-2 py-1.5 text-[11px]"
                                >
                                  <div className="flex min-w-0 items-center gap-2">
                                    <PlayerAvatar name={p.name} role={p.role} size={24} />
                                    <div className="min-w-0">
                                      <div className="truncate font-medium text-white">
                                        {p.name}
                                      </div>
                                      <div className="text-[10px] text-[#9FB4E8]">
                                        {p.role} · {p.isOverseas ? 'OS' : 'IND'} · Base{' '}
                                        {formatCr(p.basePriceCr)}
                                      </div>
                                    </div>
                                  </div>
                                  <div className="shrink-0 text-right font-mono text-[10px] tabular-nums">
                                    {p.status === 'LIVE' ? (
                                      <span className="font-semibold text-[#FFD166]">LIVE</span>
                                    ) : p.status === 'SOLD' && p.soldToTeamId ? (
                                      <span className="flex items-center gap-1 text-[#34D399]">
                                        <TeamCrest teamId={p.soldToTeamId} size={13} />
                                        {p.soldPriceCr !== undefined ? formatCr(p.soldPriceCr) : 'SOLD'}
                                      </span>
                                    ) : p.status === 'UNSOLD' ? (
                                      <span className="text-[#FDA4AF]">UNSOLD</span>
                                    ) : p.status === 'RETAINED' ? (
                                      <span className="text-[#93C5FD]">RET</span>
                                    ) : (
                                      <span className="text-[#C3D2F6]">PENDING</span>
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

                {activeSideTab === 'UPCOMING' && (
                  <div className="space-y-4">
                    {unsoldPlayers.length > 0 && !isUnsoldRound && isHost && (
                      <div className="rounded-lg border border-[#F4B400]/40 bg-[#122C78] p-3">
                        <div className="text-xs font-semibold text-[#FFD166]">
                          {unsoldPlayers.length} Unsold Players
                        </div>
                        <p className="mt-1 text-[11px] text-[#DCE6FF]">
                          Bring unsold lots back for a second chance.
                        </p>
                        <button
                          onClick={onRunUnsoldRound}
                          className="mt-2.5 w-full rounded bg-[#F4B400]/20 py-1.5 text-xs font-semibold text-[#FFD166] transition-colors hover:bg-[#F4B400]/30"
                        >
                          Start Unsold Round
                        </button>
                      </div>
                    )}

                    <div>
                      <div className="mb-2 text-[11px] font-medium text-[#B2C4F0]">
                        Up Next ({upcomingPlayers.length} shown)
                      </div>
                      <div className="divide-y divide-white/10">
                        {upcomingPlayers.slice(0, 20).map((p) => (
                          <div key={p.id} className="flex items-center justify-between gap-2 py-2">
                            <div className="flex min-w-0 items-center gap-2.5">
                              <PlayerAvatar name={p.name} role={p.role} size={28} />
                              <div className="min-w-0">
                                <div className="truncate text-xs font-medium text-white">{p.name}</div>
                                <div className="text-[11px] text-[#B2C4F0]">
                                  {p.role} · {p.setId} · {p.isOverseas ? p.country : 'IND'}
                                </div>
                              </div>
                            </div>
                            <div className="shrink-0 font-mono text-[11px] tabular-nums text-[#FFD166]">
                              {formatCr(p.basePriceCr)}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {activeSideTab === 'FEED' && (
                  <div className="space-y-2">
                    {bidLog.length === 0 ? (
                      <div className="py-8 text-center text-xs text-[#B2C4F0]">
                        Auction events will appear here.
                      </div>
                    ) : (
                      bidLog.slice(0, 50).map((ev) => (
                        <div
                          key={ev.id}
                          className={`rounded border px-3 py-2 text-xs ${
                            ev.type === 'SOLD'
                              ? 'border-[#34D399]/45 bg-[#34D399]/12 text-[#D1FAE5]'
                              : ev.type === 'UNSOLD'
                              ? 'border-[#F43F5E]/45 bg-[#F43F5E]/12 text-[#FFE4E6]'
                              : ev.type === 'RTM_USED' || ev.type === 'RTM_COUNTER'
                              ? 'border-[#60A5FA]/45 bg-[#60A5FA]/12 text-[#DBEAFE]'
                              : 'border-white/10 bg-[#0A1D56]/75 text-[#DCE6FF]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-white">{ev.playerName}</span>
                            {ev.amountCr !== undefined && (
                              <span className="font-mono text-[11px] tabular-nums text-[#FFD166]">
                                {formatCr(ev.amountCr)}
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 text-[11px] opacity-90">{ev.message}</div>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </aside>
      </div>
      <IplRulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} />
    </div>
  );
}
