import { useEffect, useState } from 'react';
import type { Player, PlayerRole, TeamId } from '../types';
import { TEAM_MAP } from '../data/teams';
import { serverApiUrl } from '../utils/serverUrl';

const ROLE_PORTRAITS: Record<PlayerRole, string> = {
  BAT: '/src/assets/images/player_portrait_batter_1798522323590.jpg',
  BOWL: '/src/assets/images/player_portrait_bowler_1798522324598.jpg',
  AR: '/src/assets/images/player_portrait_allrounder_1798522326093.jpg',
  WK: '/src/assets/images/player_portrait_keeper_1798522325213.jpg',
};

const COUNTRY_CODES: Record<string, string> = {
  India: 'IND',
  Australia: 'AUS',
  England: 'ENG',
  'South Africa': 'SA',
  'New Zealand': 'NZ',
  'West Indies': 'WI',
  Afghanistan: 'AFG',
  'Sri Lanka': 'SL',
  Bangladesh: 'BAN',
  Zimbabwe: 'ZIM',
  Ireland: 'IRE',
  Namibia: 'NAM',
  Netherlands: 'NED',
  Singapore: 'SGP',
  Nepal: 'NEP',
};

function getInitials(name: string): string {
  return name
    .split(' ')
    .filter(Boolean)
    .map((n) => n[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

function getPhotoSrc(name: string): string {
  return serverApiUrl(`/api/player-photo?name=${encodeURIComponent(name)}`);
}

interface PlayerPortraitProps {
  player: Player;
  accentTeamId?: TeamId | null;
}

export function PlayerPortrait({ player, accentTeamId }: PlayerPortraitProps) {
  const [realLoaded, setRealLoaded] = useState(false);
  const [realFailed, setRealFailed] = useState(false);
  const [fallbackFailed, setFallbackFailed] = useState(false);

  useEffect(() => {
    setRealLoaded(false);
    setRealFailed(false);
    setFallbackFailed(false);
  }, [player.id, player.name]);

  const accentColor = accentTeamId
    ? TEAM_MAP[accentTeamId].primaryColor
    : player.prevTeam
    ? TEAM_MAP[player.prevTeam].primaryColor
    : '#F4B400';

  const initials = getInitials(player.name);
  const countryCode = COUNTRY_CODES[player.country] ?? player.country.slice(0, 3).toUpperCase();

  return (
    <div
      className="relative aspect-[3/4] w-full overflow-hidden rounded-lg border-2 bg-[#06123B] shadow-xl"
      style={{
        borderColor: `${accentColor}AA`,
        boxShadow: `0 12px 30px -10px ${accentColor}55`,
      }}
    >
      {/* Role-matched studio fallback portrait */}
      {!fallbackFailed ? (
        <img
          src={ROLE_PORTRAITS[player.role]}
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setFallbackFailed(true)}
          className="h-full w-full object-cover object-top"
        />
      ) : (
        <div
          className="flex h-full w-full flex-col items-center justify-center p-4 text-center"
          style={{
            background: `radial-gradient(circle at 50% 35%, ${accentColor}44, #06123B 75%)`,
          }}
        >
          <span
            className="text-5xl font-bold text-white"
            style={{ fontFamily: 'Barlow Condensed, sans-serif' }}
          >
            {initials}
          </span>
        </div>
      )}

      {/* Authentic Wikimedia player photo layered seamlessly on top */}
      {!realFailed && (
        <img
          src={getPhotoSrc(player.name)}
          alt={`${player.name} — ${player.role}`}
          referrerPolicy="no-referrer"
          onLoad={() => setRealLoaded(true)}
          onError={() => setRealFailed(true)}
          className={`absolute inset-0 h-full w-full object-cover object-top transition-opacity duration-200 ${
            realLoaded ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}

      {/* Measured scrim for legible rating & country corner metadata */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'linear-gradient(180deg, rgba(6,18,59,0.58) 0%, transparent 28%, transparent 60%, rgba(6,18,59,0.95) 100%)',
        }}
      />

      {/* Top row: Role + Country */}
      <div className="absolute top-2.5 right-2.5 left-2.5 flex items-center justify-between text-[10px] font-mono font-semibold tracking-wider text-white">
        <span className="rounded border border-white/15 bg-[#06123B]/80 px-1.5 py-0.5">
          {player.role}
        </span>
        <span className="rounded border border-white/15 bg-[#06123B]/80 px-1.5 py-0.5 text-[#FFD166]">
          {countryCode}
        </span>
      </div>

      {/* Bottom: Impact Rating & Capped Status */}
      <div className="absolute right-2.5 bottom-2 left-2.5 flex items-end justify-between">
        <div className="min-w-0 pr-1">
          <div className="text-[10px] text-[#DCE6FF]">
            {player.capped ? 'Capped' : 'Uncapped'}
          </div>
          <div className="truncate text-xs font-semibold text-white">
            {player.name.split(' ').slice(-1)[0]}
          </div>
        </div>
        <div className="shrink-0 text-right leading-none">
          <div className="text-[9px] text-[#C3D2F6]">OVR</div>
          <div className="font-mono text-xl font-bold tabular-nums text-[#FFD166]">
            {player.rating}
          </div>
        </div>
      </div>
    </div>
  );
}

interface PlayerAvatarProps {
  name: string;
  role: PlayerRole;
  size?: number;
}

export function PlayerAvatar({ name, role, size = 30 }: PlayerAvatarProps) {
  const [realLoaded, setRealLoaded] = useState(false);
  const [realFailed, setRealFailed] = useState(false);
  const [fallbackFailed, setFallbackFailed] = useState(false);

  useEffect(() => {
    setRealLoaded(false);
    setRealFailed(false);
    setFallbackFailed(false);
  }, [name]);

  return (
    <div
      className="relative shrink-0 overflow-hidden rounded-full border border-[#F4B400]/35 bg-[#06123B]"
      style={{ width: size, height: size }}
    >
      {!fallbackFailed ? (
        <img
          src={ROLE_PORTRAITS[role]}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFallbackFailed(true)}
          className="h-full w-full object-cover object-top"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center text-[9px] font-bold text-[#FFD166]">
          {getInitials(name)}
        </div>
      )}
      {!realFailed && (
        <img
          src={getPhotoSrc(name)}
          alt={name}
          loading="lazy"
          referrerPolicy="no-referrer"
          onLoad={() => setRealLoaded(true)}
          onError={() => setRealFailed(true)}
          className={`absolute inset-0 h-full w-full object-cover object-top transition-opacity duration-200 ${
            realLoaded ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}
    </div>
  );
}
