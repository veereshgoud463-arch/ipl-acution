import {
  AuctionMode,
  OVERSEAS_MAX,
  Player,
  PlayerRole,
  SQUAD_MAX,
  SQUAD_MIN,
  TeamId,
  TeamState,
  TOTAL_MEGA_PURSE,
  XI_OVERSEAS_MAX,
} from '../types';
import { TEAMS } from '../data/teams';

export function formatCr(amountCr: number): string {
  if (amountCr <= 0) return '₹0';
  if (amountCr < 1) {
    const lakhs = Math.round(amountCr * 100);
    return `₹${lakhs} L`;
  }
  const rounded = Math.round(amountCr * 100) / 100;
  const formatted = Number.isInteger(rounded)
    ? rounded.toString()
    : rounded.toFixed(2).replace(/0$/, '');
  return `₹${formatted} Cr`;
}

/**
 * Exact IPL Auction increment slabs:
 * < 1 Cr  -> +0.05 Cr (5 Lakh)
 * 1-2 Cr  -> +0.10 Cr (10 Lakh)
 * 2-5 Cr  -> +0.20 Cr (20 Lakh)
 * >= 5 Cr -> +0.25 Cr (25 Lakh)
 */
export function getNextBidIncrement(currentBidCr: number): number {
  if (currentBidCr < 1) return 0.05;
  if (currentBidCr < 2) return 0.1;
  if (currentBidCr < 5) return 0.2;
  return 0.25;
}

export function roundCr(val: number): number {
  return Math.round(val * 100) / 100;
}

export function getNextBidAmount(currentBidCr: number, hasBids: boolean, basePriceCr: number): number {
  if (!hasBids) return roundCr(basePriceCr);
  return roundCr(currentBidCr + getNextBidIncrement(currentBidCr));
}

export function getSquadCounts(team: TeamState) {
  let overseas = 0;
  const roles: Record<PlayerRole, number> = { BAT: 0, BOWL: 0, AR: 0, WK: 0 };
  for (const entry of team.squad) {
    if (entry.player.isOverseas) overseas += 1;
    roles[entry.player.role] += 1;
  }
  return {
    total: team.squad.length,
    overseas,
    indian: team.squad.length - overseas,
    roles,
  };
}

/**
 * Minimum purse a franchise must reserve to fill remaining slots to SQUAD_MIN at ₹0.30 Cr each.
 */
export function getMaxLegalBid(team: TeamState): number {
  const remainingSlotsToMin = Math.max(0, SQUAD_MIN - team.squad.length - 1);
  const reserve = remainingSlotsToMin * 0.3;
  return roundCr(Math.max(0, team.purseCr - reserve));
}

export function canTeamBid(
  team: TeamState,
  player: Player,
  nextBidCr: number
): { allowed: boolean; reason?: string } {
  const counts = getSquadCounts(team);
  if (counts.total >= SQUAD_MAX) {
    return { allowed: false, reason: 'Squad full (25 max)' };
  }
  if (player.isOverseas && counts.overseas >= OVERSEAS_MAX) {
    return { allowed: false, reason: 'Overseas cap (8 max)' };
  }
  if (team.purseCr < nextBidCr) {
    return { allowed: false, reason: 'Insufficient purse' };
  }
  const maxLegal = getMaxLegalBid(team);
  if (nextBidCr > maxLegal) {
    return { allowed: false, reason: `Must reserve purse for ${Math.max(0, SQUAD_MIN - counts.total - 1)} min slots` };
  }
  return { allowed: true };
}

export function buildInitialTeams(mode: AuctionMode, allPlayers: Player[]): TeamState[] {
  return TEAMS.map((config) => {
    if (mode === 'OPEN_MEGA') {
      return {
        ...config,
        purseCr: TOTAL_MEGA_PURSE,
        rtmRemaining: 0,
        squad: [],
      };
    }

    const retainedPlayers = allPlayers.filter((p) => p.retainedBy === config.id);
    const spent = retainedPlayers.reduce((sum, p) => sum + (p.retentionCostCr ?? 0), 0);

    return {
      ...config,
      purseCr: roundCr(TOTAL_MEGA_PURSE - spent),
      rtmRemaining: config.retentionRtmCount,
      squad: retainedPlayers.map((p) => ({
        player: p,
        priceCr: p.retentionCostCr ?? p.basePriceCr,
        acquiredVia: 'RETAINED' as const,
        timestamp: Date.now(),
      })),
    };
  });
}

export function buildAuctionOrder(mode: AuctionMode, allPlayers: Player[]): Player[] {
  const setOrder = ['M1', 'M2', 'BA1', 'AL1', 'WK1', 'FA1', 'SP1', 'UC1'];
  const eligible = mode === 'OPEN_MEGA' ? allPlayers : allPlayers.filter((p) => !p.retainedBy);

  const grouped: Player[] = [];
  for (const setId of setOrder) {
    const inSet = eligible.filter((p) => p.setId === setId);
    // Light seeded shuffle within each set so each auction feels fresh
    const shuffled = [...inSet].sort((a, b) => {
      // Keep top marquee stars prominent near start of set
      if (setId === 'M1' || setId === 'M2') {
        return b.rating - a.rating + (Math.random() * 6 - 3);
      }
      return b.marketValueCr - a.marketValueCr + (Math.random() * 7 - 3.5);
    });
    grouped.push(...shuffled);
  }
  return grouped;
}

/**
 * Evaluate the maximum price an AI team is genuinely willing to pay for a player.
 * Uses role need, budget pacing, overseas scarcity, star/youth bias, and nostalgia.
 */
export function computeAiMaxBid(
  team: TeamState,
  player: Player,
  remainingLotsCount: number,
  noiseFactor: number
): number {
  const counts = getSquadCounts(team);
  if (counts.total >= SQUAD_MAX) return 0;
  if (player.isOverseas && counts.overseas >= OVERSEAS_MAX) return 0;

  // Target ideal counts for a balanced 22-player squad
  const idealRoles: Record<PlayerRole, number> = {
    BAT: 6,
    WK: 3,
    AR: 5,
    BOWL: 8,
  };
  const deficit = Math.max(0, idealRoles[player.role] - counts.roles[player.role]);
  const roleNeedMult =
    deficit >= 3 ? 1.24 : deficit === 2 ? 1.14 : deficit === 1 ? 1.04 : counts.roles[player.role] >= idealRoles[player.role] + 2 ? 0.62 : 0.82;

  // Budget pacing: how rich is this team relative to remaining slots needed?
  const slotsLeftToIdeal = Math.max(1, 19 - counts.total);
  const pursePerSlot = team.purseCr / slotsLeftToIdeal;
  const budgetHealth = Math.min(1.38, Math.max(0.55, pursePerSlot / 4.2));

  // Style biases
  let styleMult = team.aggression;
  if (player.rating >= 90) styleMult *= team.starBias;
  if (!player.capped) styleMult *= team.youthBias;
  if (player.role === 'BOWL') styleMult *= team.bowlingBias;
  if (player.role === 'BAT' || player.role === 'WK') styleMult *= team.battingBias;

  // Former franchise affinity (realistic bidding loyalty)
  const loyaltyMult = player.prevTeam === team.id ? 1.1 : 1.0;

  // Overseas slot scarcity
  const overseasSlotsLeft = OVERSEAS_MAX - counts.overseas;
  const overseasMult = player.isOverseas
    ? overseasSlotsLeft <= 1
      ? player.rating >= 89
        ? 1.05
        : 0.55
      : 1.0
    : 1.06; // Indian players are slightly more prized

  // Urgency boost late in auction if under minimum squad
  const urgencyMult =
    remainingLotsCount < 16 && counts.total < SQUAD_MIN ? 1.32 : 1.0;

  const rawMax =
    player.marketValueCr *
    roleNeedMult *
    budgetHealth *
    styleMult *
    loyaltyMult *
    overseasMult *
    urgencyMult *
    noiseFactor;

  const legalCap = getMaxLegalBid(team);
  // Also prevent a single AI team from spending >52% of its remaining purse on one player if under 12 players
  const prudenceCap = counts.total < 12 ? Math.max(player.basePriceCr, team.purseCr * 0.52) : legalCap;
  return roundCr(Math.min(rawMax, legalCap, prudenceCap));
}

export function pickPlayingXI(team: TeamState): { xi: TeamState['squad']; xiRating: number; xiOverseas: number } {
  const sorted = [...team.squad].sort((a, b) => b.player.rating - a.player.rating);
  const xi: TeamState['squad'] = [];
  let overseasCount = 0;

  const addIfEligible = (entry: TeamState['squad'][number]) => {
    if (xi.length >= 11) return false;
    if (xi.some((e) => e.player.id === entry.player.id)) return false;
    if (entry.player.isOverseas && overseasCount >= XI_OVERSEAS_MAX) return false;
    xi.push(entry);
    if (entry.player.isOverseas) overseasCount += 1;
    return true;
  };

  // Guarantee 1 WK, 3 BAT/WK, 1 AR, 3 BOWL/AR first
  const topWk = sorted.find(
    (e) => e.player.role === 'WK' && (!e.player.isOverseas || overseasCount < XI_OVERSEAS_MAX)
  );
  if (topWk) addIfEligible(topWk);

  for (const e of sorted.filter((x) => x.player.role === 'BAT')) {
    if (xi.filter((x) => x.player.role === 'BAT' || x.player.role === 'WK').length >= 4) break;
    addIfEligible(e);
  }
  for (const e of sorted.filter((x) => x.player.role === 'AR')) {
    if (xi.filter((x) => x.player.role === 'AR').length >= 2) break;
    addIfEligible(e);
  }
  for (const e of sorted.filter((x) => x.player.role === 'BOWL')) {
    if (xi.filter((x) => x.player.role === 'BOWL').length >= 3) break;
    addIfEligible(e);
  }
  // Fill remaining best available
  for (const e of sorted) {
    if (xi.length >= 11) break;
    addIfEligible(e);
  }

  const xiRating =
    xi.length > 0
      ? Math.round((xi.reduce((sum, e) => sum + e.player.rating, 0) / xi.length) * 10) / 10
      : 0;

  return { xi, xiRating, xiOverseas: overseasCount };
}

export function getSquadEvaluation(team: TeamState): {
  squadRating: number;
  xiRating: number;
  xiOverseas: number;
  grade: string;
  balanceNote: string;
  xi: TeamState['squad'];
} {
  const counts = getSquadCounts(team);
  const { xi, xiRating, xiOverseas } = pickPlayingXI(team);
  const top15 = [...team.squad]
    .sort((a, b) => b.player.rating - a.player.rating)
    .slice(0, 15);
  const baseRating =
    top15.length > 0
      ? top15.reduce((sum, e) => sum + e.player.rating, 0) / top15.length
      : 0;

  // Balance bonus/penalty
  let balanceAdj = 0;
  if (counts.roles.WK >= 2) balanceAdj += 1.2;
  else if (counts.roles.WK === 0) balanceAdj -= 4;
  if (counts.roles.BOWL >= 6) balanceAdj += 1.4;
  else if (counts.roles.BOWL < 4) balanceAdj -= 3;
  if (counts.roles.AR >= 3) balanceAdj += 1.2;
  if (counts.total >= SQUAD_MIN) balanceAdj += 1.5;
  else balanceAdj -= (SQUAD_MIN - counts.total) * 0.6;

  const squadRating = Math.max(0, Math.min(99, Math.round((baseRating + balanceAdj) * 10) / 10));

  let grade = 'C';
  if (squadRating >= 91) grade = 'A+';
  else if (squadRating >= 88.5) grade = 'A';
  else if (squadRating >= 85.5) grade = 'B+';
  else if (squadRating >= 82.5) grade = 'B';
  else if (squadRating >= 79) grade = 'C+';

  let balanceNote = 'Well-rounded squad with strong match-ups.';
  if (counts.total < SQUAD_MIN) {
    balanceNote = `Short of the 18-player minimum (${counts.total}/${SQUAD_MIN}).`;
  } else if (counts.roles.WK < 2) {
    balanceNote = 'Thin on backup wicketkeeping cover.';
  } else if (counts.roles.BOWL < 5) {
    balanceNote = 'Light on specialist bowling depth.';
  } else if (counts.roles.AR >= 4 && counts.roles.BOWL >= 6) {
    balanceNote = 'Deep batting & versatile multi-phase bowling unit.';
  }

  return { squadRating, xiRating, xiOverseas, grade, balanceNote, xi };
}
