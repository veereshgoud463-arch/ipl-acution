import type {
  AuctionMode,
  AuctionSetId,
  BidEvent,
  LotPhase,
  PendingRtmState,
  Player,
  TeamId,
  TeamState,
} from '../types';

export type RoomStatus = 'LOBBY' | 'PLAYING' | 'PAUSED' | 'SUMMARY';

export interface RoomParticipant {
  id: string;
  name: string;
  teamId: TeamId;
  isHost: boolean;
  connected: boolean;
  passedCurrentLot: boolean;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  teamId: TeamId;
  text: string;
  timestamp: number;
}

export interface SlotPlayerPreview {
  id: string;
  name: string;
  role: Player['role'];
  country: string;
  isOverseas: boolean;
  basePriceCr: number;
  rating: number;
  status: 'PENDING' | 'LIVE' | 'SOLD' | 'UNSOLD' | 'RETAINED';
  soldToTeamId?: TeamId;
  soldPriceCr?: number;
}

export interface AuctionSlotSummary {
  setId: AuctionSetId;
  title: string;
  subtitle: string;
  enabled: boolean;
  totalCount: number;
  remainingCount: number;
  soldCount: number;
  unsoldCount: number;
  players: SlotPlayerPreview[];
}

export interface RoomSnapshot {
  code: string;
  status: RoomStatus;
  mode: AuctionMode;
  speed: 1 | 2 | 3;
  hostId: string;
  enabledSlots: AuctionSetId[];
  /** Populated EXCLUSIVELY for the room host — undefined for non-host friends */
  slots?: AuctionSlotSummary[];
  participants: RoomParticipant[];
  teams: TeamState[];
  currentPlayer: Player | null;
  lotNumber: number;
  totalLots: number;
  upcomingPlayers: Player[];
  unsoldPlayers: Player[];
  isUnsoldRound: boolean;
  phase: LotPhase;
  currentBidCr: number;
  hasBids: boolean;
  highestBidderId: TeamId | null;
  auctioneerCall: string;
  timerRemainingMs: number;
  timerDurationMs: number;
  pendingRtm: PendingRtmState | null;
  bidLog: BidEvent[];
  chat: ChatMessage[];
  gavelAnimKey: number;
  bidFlashKey: number;
}

export type ClientToServerMessage =
  | {
      type: 'CREATE_ROOM';
      name: string;
      teamId: TeamId;
      mode: AuctionMode;
    }
  | {
      type: 'JOIN_ROOM';
      code: string;
      name: string;
      preferredTeamId?: TeamId;
      reconnectToken?: string;
    }
  | {
      type: 'SELECT_TEAM';
      teamId: TeamId;
    }
  | {
      type: 'SET_OPTIONS';
      mode?: AuctionMode;
      speed?: 1 | 2 | 3;
      enabledSlots?: AuctionSetId[];
    }
  | {
      type: 'JUMP_TO_SLOT';
      setId: AuctionSetId;
    }
  | {
      type: 'START_AUCTION';
    }
  | {
      type: 'BID';
      jumpAddCr?: number;
    }
  | {
      type: 'PASS_LOT';
    }
  | {
      type: 'RTM_DECISION';
      useRtm: boolean;
    }
  | {
      type: 'RTM_COUNTER';
      finalBidCr: number;
    }
  | {
      type: 'RTM_CONFIRM';
      match: boolean;
    }
  | {
      type: 'NEXT_LOT';
    }
  | {
      type: 'PAUSE_TOGGLE';
      paused: boolean;
    }
  | {
      type: 'RUN_UNSOLD_ROUND';
    }
  | {
      type: 'FINISH_AUCTION';
    }
  | {
      type: 'RESTART_AUCTION';
    }
  | {
      type: 'RETURN_TO_LOBBY';
    }
  | {
      type: 'CHAT';
      text: string;
    }
  | {
      type: 'LEAVE_ROOM';
    }
  | {
      type: 'PING';
    };

export type ServerToClientMessage =
  | {
      type: 'JOINED';
      roomCode: string;
      participantId: string;
      reconnectToken: string;
      snapshot: RoomSnapshot;
    }
  | {
      type: 'STATE';
      snapshot: RoomSnapshot;
    }
  | {
      type: 'CHAT_MESSAGE';
      message: ChatMessage;
    }
  | {
      type: 'SOUND';
      sound:
        | 'BID_USER'
        | 'BID_OTHER'
        | 'TICK'
        | 'TICK_URGENT'
        | 'SOLD_WIN'
        | 'SOLD_OTHER'
        | 'UNSOLD'
        | 'RTM';
      winnerTeamId?: TeamId;
    }
  | {
      type: 'ERROR';
      message: string;
    }
  | {
      type: 'LEFT';
    }
  | {
      type: 'PONG';
    };
