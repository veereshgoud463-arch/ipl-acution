export type TeamId =
  | 'CSK'
  | 'MI'
  | 'RCB'
  | 'KKR'
  | 'SRH'
  | 'RR'
  | 'DC'
  | 'PBKS'
  | 'LSG'
  | 'GT';

export type PlayerRole = 'BAT' | 'BOWL' | 'AR' | 'WK';

export type BowlingStyle =
  | 'Right-arm Fast'
  | 'Left-arm Fast'
  | 'Right-arm Medium'
  | 'Left-arm Medium'
  | 'Leg Spin'
  | 'Off Spin'
  | 'Left-arm Orthodox'
  | 'Left-arm Chinaman'
  | 'None';

export type AuctionSetId = 'M1' | 'M2' | 'BA1' | 'AL1' | 'WK1' | 'FA1' | 'SP1' | 'UC1';

export type AuctionMode = 'CLASSIC_RETENTIONS' | 'OPEN_MEGA';

export type GameState =
  | 'TITLE_MENU'
  | 'TEAM_SELECT'
  | 'PLAYING'
  | 'PAUSED'
  | 'SUMMARY';

export interface Player {
  id: string;
  name: string;
  country: string;
  isOverseas: boolean;
  role: PlayerRole;
  subRole: string;
  battingStyle: 'RHB' | 'LHB';
  bowlingStyle: BowlingStyle;
  age: number;
  capped: boolean;
  setId: AuctionSetId;
  basePriceCr: number; // In Crores (e.g. 2.0, 1.5, 1.0, 0.75, 0.5, 0.3)
  rating: number; // 65 - 97 realistic IPL T20 impact rating
  marketValueCr: number; // Expected auction clearing price for AI valuation
  activeCycle: string; // internal metadata — not shown in UI
  prevTeam?: TeamId;
  retainedBy?: TeamId;
  retentionCostCr?: number;
  stats: {
    matches: number;
    runs?: number;
    strikeRate?: number;
    average?: number;
    wickets?: number;
    economy?: number;
  };
  highlight: string;
}

export interface SquadEntry {
  player: Player;
  priceCr: number;
  acquiredVia: 'RETAINED' | 'AUCTION' | 'RTM';
  timestamp: number;
}

export interface TeamConfig {
  id: TeamId;
  name: string;
  shortName: string;
  city: string;
  stadium: string;
  primaryColor: string;
  secondaryColor: string;
  textOnPrimary: string;
  titles: number;
  strategyLabel: string;
  aggression: number; // 0.85 - 1.18
  starBias: number; // prefers high-rated marquee players
  youthBias: number; // prefers uncapped breakout players
  bowlingBias: number;
  battingBias: number;
  totalPurseCr: number;
  retentionRtmCount: number;
}

export interface TeamState extends TeamConfig {
  purseCr: number;
  rtmRemaining: number;
  squad: SquadEntry[];
}

export type LotPhase =
  | 'INTRO'
  | 'BIDDING'
  | 'RTM_OFFER' // Previous team decides to exercise RTM
  | 'RTM_COUNTER' // Winning bidder gets one final hike opportunity
  | 'RTM_CONFIRM' // Previous team accepts or declines the counter bid
  | 'SOLD'
  | 'UNSOLD';

export interface BidEvent {
  id: string;
  lotNumber: number;
  playerName: string;
  teamId?: TeamId;
  amountCr?: number;
  type: 'OPEN' | 'BID' | 'RTM_USED' | 'RTM_COUNTER' | 'RTM_DECLINED' | 'SOLD' | 'UNSOLD' | 'CALL';
  message: string;
}

export interface PendingRtmState {
  rtmTeamId: TeamId;
  winningTeamId: TeamId;
  originalBidCr: number;
  counterBidCr: number;
}

export interface SavedAuctionRecord {
  id: string;
  date: string;
  teamId: TeamId;
  teamName: string;
  mode: AuctionMode;
  squadSize: number;
  spentCr: number;
  remainingCr: number;
  squadRating: number;
  xiRating: number;
  topBuyName: string;
  topBuyCr: number;
}

export const AUCTION_SETS: { id: AuctionSetId; title: string; subtitle: string }[] = [
  { id: 'M1', title: 'Marquee Set 1', subtitle: 'Headline captains & match-winners' },
  { id: 'M2', title: 'Marquee Set 2', subtitle: 'Franchise icons & global stars' },
  { id: 'BA1', title: 'Capped Batters', subtitle: 'Top-order anchors & finishers' },
  { id: 'AL1', title: 'Capped All-Rounders', subtitle: 'Two-skill T20 game changers' },
  { id: 'WK1', title: 'Capped Wicketkeepers', subtitle: 'Explosive glovemen' },
  { id: 'FA1', title: 'Capped Fast Bowlers', subtitle: 'Powerplay & death specialists' },
  { id: 'SP1', title: 'Capped Spinners', subtitle: 'Middle-overs wicket takers' },
  { id: 'UC1', title: 'Uncapped Emerging Stars', subtitle: 'Breakout & domestic Indian talent' },
];

export const SQUAD_MIN = 18;
export const SQUAD_MAX = 25;
export const OVERSEAS_MAX = 8;
export const XI_OVERSEAS_MAX = 4;
export const TOTAL_MEGA_PURSE = 120;

export const IPL_RULES: { title: string; detail: string }[] = [
  {
    title: 'Squad Size (18–25)',
    detail: 'Each franchise must build a squad of 18 to 25 players.',
  },
  {
    title: 'Overseas Squad Limit (8 Max)',
    detail: 'Maximum of 8 overseas players allowed per franchise squad.',
  },
  {
    title: 'Playing XI Limit (4 Overseas Max)',
    detail: 'Maximum of 4 overseas players can be fielded in any Playing XI.',
  },
  {
    title: 'Purse Budget (₹120 Cr)',
    detail: 'Every franchise starts with ₹120 Cr total purse (retentions deducted in Retentions & RTM mode).',
  },
  {
    title: 'Mandatory Reserve Rule',
    detail: 'Franchises must keep ₹30 L per remaining empty slot needed to reach the 18-player minimum.',
  },
  {
    title: 'Official Bid Slabs',
    detail: '< ₹1 Cr: +₹5 L · ₹1–2 Cr: +₹10 L · ₹2–5 Cr: +₹20 L · ₹5 Cr+: +₹25 L.',
  },
  {
    title: 'Right-to-Match (RTM)',
    detail: 'Previous franchises with RTM cards can match the winning bid; the winner gets one final counter-hike.',
  },
];
