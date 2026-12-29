import type { TeamId } from '../types';
import { TEAM_MAP } from '../data/teams';

interface TeamCrestProps {
  teamId: TeamId;
  size?: number;
  className?: string;
}

/**
 * Rich inline SVG franchise emblems crafted with each IPL team's iconic
 * colors, silhouette motifs, and crisp broadcast contrast.
 */
export function TeamCrest({ teamId, size = 36, className = '' }: TeamCrestProps) {
  const team = TEAM_MAP[teamId];

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      className={`shrink-0 ${className}`}
      aria-label={`${team.name} logo`}
      role="img"
    >
      <defs>
        <linearGradient id={`logo-bg-${teamId}`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={team.primaryColor} />
          <stop offset="100%" stopColor={team.secondaryColor} />
        </linearGradient>
        <linearGradient id={`logo-gold-${teamId}`} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#FFF0A8" />
          <stop offset="55%" stopColor="#F4B400" />
          <stop offset="100%" stopColor="#B87600" />
        </linearGradient>
      </defs>

      {teamId === 'CSK' && (
        <g>
          {/* Classic Yellow & Royal Blue Crowned Crest */}
          <path d="M32 4 L56 12 L53 38 C51 49 42 56 32 60 C22 56 13 49 11 38 L8 12 Z" fill="#FACC15" stroke="#1E3A8A" strokeWidth="3" />
          <path d="M18 19 L25 26 L32 14 L39 26 L46 19 L43 32 L21 32 Z" fill="#1E3A8A" />
          <path d="M21 32 H43 L41 37 H23 Z" fill="#B45309" />
          <text x="32" y="51" textAnchor="middle" fontFamily="Barlow Condensed, sans-serif" fontWeight="700" fontSize="14.5" fill="#1E3A8A" letterSpacing="0.04em">CSK</text>
        </g>
      )}

      {teamId === 'MI' && (
        <g>
          {/* Electric Blue & Gold Chakra Emblem */}
          <circle cx="32" cy="32" r="28" fill="#0A3A8A" stroke={`url(#logo-gold-MI)`} strokeWidth="3" />
          <g stroke="#F4B400" strokeWidth="2.4" strokeLinecap="round">
            <line x1="32" y1="6" x2="32" y2="14" />
            <line x1="32" y1="50" x2="32" y2="58" />
            <line x1="6" y1="32" x2="14" y2="32" />
            <line x1="50" y1="32" x2="58" y2="32" />
            <line x1="13" y1="13" x2="19" y2="19" />
            <line x1="45" y1="45" x2="51" y2="51" />
            <line x1="51" y1="13" x2="45" y2="19" />
            <line x1="19" y1="45" x2="13" y2="51" />
          </g>
          <circle cx="32" cy="32" r="17" fill="#1D4ED8" stroke="#FFD166" strokeWidth="2" />
          <text x="32" y="38" textAnchor="middle" fontFamily="Barlow Condensed, sans-serif" fontWeight="700" fontSize="18" fill="#FFFFFF" letterSpacing="0.05em">MI</text>
        </g>
      )}

      {teamId === 'RCB' && (
        <g>
          {/* Crimson, Black & Gold Royal Crowned Shield */}
          <path d="M32 3 L55 12 L52 40 C50 51 42 57 32 61 C22 57 14 51 12 40 L9 12 Z" fill="#111827" stroke={`url(#logo-gold-RCB)`} strokeWidth="2.8" />
          <path d="M32 7 L51 14 L48 39 C46.5 48 40 53.5 32 56.5 C24 53.5 17.5 48 16 39 L13 14 Z" fill="#DC2626" opacity="0.92" />
          <path d="M20 20 L26 26 L32 14 L38 26 L44 20 L41 31 H23 Z" fill="#F4B400" />
          <text x="32" y="48" textAnchor="middle" fontFamily="Barlow Condensed, sans-serif" fontWeight="700" fontSize="15.5" fill="#FDE68A" letterSpacing="0.04em">RCB</text>
        </g>
      )}

      {teamId === 'KKR' && (
        <g>
          {/* Royal Purple & Gold Knight-Helm Shield */}
          <path d="M32 3 L56 11 L52 40 C50 50 42 56 32 60 C22 56 14 50 12 40 L8 11 Z" fill="#3B0764" stroke={`url(#logo-gold-KKR)`} strokeWidth="3" />
          <path d="M18 16 L28 24 L32 12 L36 24 L46 16 L43 32 L32 37 L21 32 Z" fill="#F4B400" opacity="0.95" />
          <path d="M27 25 H37 L35 32 L32 34 L29 32 Z" fill="#3B0764" />
          <text x="32" y="51" textAnchor="middle" fontFamily="Barlow Condensed, sans-serif" fontWeight="700" fontSize="14.5" fill="#FDE68A" letterSpacing="0.04em">KKR</text>
        </g>
      )}

      {teamId === 'SRH' && (
        <g>
          {/* Rising Sun Orange, Black & Gold Emblem */}
          <circle cx="32" cy="32" r="28" fill="#111827" stroke="#F97316" strokeWidth="3" />
          <path d="M10 35 A22 22 0 0 1 54 35 Z" fill="#EA580C" />
          <path d="M16 35 L20 19 L28 28 L32 12 L36 28 L44 19 L48 35 Z" fill="#FACC15" opacity="0.9" />
          <rect x="10" y="34" width="44" height="3" fill="#111827" />
          <text x="32" y="50" textAnchor="middle" fontFamily="Barlow Condensed, sans-serif" fontWeight="700" fontSize="15.5" fill="#FFFFFF" letterSpacing="0.05em">SRH</text>
        </g>
      )}

      {teamId === 'RR' && (
        <g>
          {/* Royal Pink & Navy Double-Crown Crest */}
          <path d="M32 4 L56 14 L52 40 C49 50 41 56 32 60 C23 56 15 50 12 40 L8 14 Z" fill="#1E3A8A" stroke="#EC4899" strokeWidth="3" />
          <path d="M16 26 L23 19 L29 27 L32 15 L35 27 L41 19 L48 26 L44 35 H20 Z" fill="#DB2777" stroke="#FDE68A" strokeWidth="1.2" />
          <text x="32" y="51" textAnchor="middle" fontFamily="Barlow Condensed, sans-serif" fontWeight="700" fontSize="16" fill="#FFFFFF" letterSpacing="0.06em">RR</text>
        </g>
      )}

      {teamId === 'DC' && (
        <g>
          {/* Blue & Crimson Capitol Shield with 3 Stars */}
          <path d="M32 4 L55 12 L52 39 C49 50 41 56 32 60 C23 56 15 50 12 39 L9 12 Z" fill="#1D4ED8" stroke="#FFFFFF" strokeWidth="2.4" />
          <path d="M32 4 L55 12 L52 39 C49 50 41 56 32 60 Z" fill="#DC2626" opacity="0.92" />
          <circle cx="22" cy="18" r="2.2" fill="#FDE68A" />
          <circle cx="32" cy="14" r="2.6" fill="#FDE68A" />
          <circle cx="42" cy="18" r="2.2" fill="#FDE68A" />
          <path d="M18 28 H46 L44 33 H20 Z" fill="#FFFFFF" opacity="0.22" />
          <text x="32" y="47" textAnchor="middle" fontFamily="Barlow Condensed, sans-serif" fontWeight="700" fontSize="18" fill="#FFFFFF" letterSpacing="0.05em">DC</text>
        </g>
      )}

      {teamId === 'PBKS' && (
        <g>
          {/* Crimson & Silver Regal Shield */}
          <path d="M32 3 L56 12 L53 39 C51 50 42 56 32 60 C22 56 13 50 11 39 L8 12 Z" fill="#BE123C" stroke="#E2E8F0" strokeWidth="2.8" />
          <path d="M18 19 L25 25 L32 13 L39 25 L46 19 L43 30 H21 Z" fill="#F4B400" />
          <path d="M22 33 H42" stroke="#E2E8F0" strokeWidth="1.6" />
          <text x="32" y="49" textAnchor="middle" fontFamily="Barlow Condensed, sans-serif" fontWeight="700" fontSize="13.5" fill="#FFFFFF" letterSpacing="0.04em">PBKS</text>
        </g>
      )}

      {teamId === 'LSG' && (
        <g>
          {/* Soaring Cyan-Navy Winged Emblem with Amber Flame */}
          <path d="M6 22 L20 18 L32 8 L44 18 L58 22 L48 36 L32 56 L16 36 Z" fill="#0284C7" stroke="#F59E0B" strokeWidth="2.6" />
          <path d="M14 25 L32 13 L50 25 L42 36 L32 50 L22 36 Z" fill="#0B2559" />
          <path d="M25 21 L32 15 L39 21 L32 27 Z" fill="#F59E0B" />
          <text x="32" y="41" textAnchor="middle" fontFamily="Barlow Condensed, sans-serif" fontWeight="700" fontSize="14.5" fill="#FFFFFF" letterSpacing="0.04em">LSG</text>
        </g>
      )}

      {teamId === 'GT' && (
        <g>
          {/* Faceted Navy-Teal & Gold Lightning Diamond */}
          <polygon points="32,4 58,28 32,60 6,28" fill="#0C1B3B" stroke={`url(#logo-gold-GT)`} strokeWidth="3" />
          <polygon points="32,10 51,28 32,53 13,28" fill="#0F766E" opacity="0.85" />
          <path d="M35 13 L25 30 H32 L29 45 L41 26 H34 Z" fill="#F4B400" opacity="0.92" />
          <text x="32" y="49" textAnchor="middle" fontFamily="Barlow Condensed, sans-serif" fontWeight="700" fontSize="15" fill="#FFFFFF" letterSpacing="0.06em">GT</text>
        </g>
      )}
    </svg>
  );
}
