import type { SavedAuctionRecord } from '../types';

const HISTORY_KEY = 'ipl_auction_2327_history_v1';
const MUTE_KEY = 'ipl_auction_2327_muted_v1';

export function loadAuctionHistory(): SavedAuctionRecord[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 8) : [];
  } catch {
    return [];
  }
}

export function saveAuctionRecord(record: SavedAuctionRecord): void {
  try {
    const current = loadAuctionHistory();
    const updated = [record, ...current].slice(0, 8);
    localStorage.setItem(HISTORY_KEY, JSON.stringify(updated));
  } catch {
    // ignore storage quota errors
  }
}

export function loadMutedPreference(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function saveMutedPreference(muted: boolean): void {
  try {
    localStorage.setItem(MUTE_KEY, muted ? 'true' : 'false');
  } catch {
    // ignore
  }
}
