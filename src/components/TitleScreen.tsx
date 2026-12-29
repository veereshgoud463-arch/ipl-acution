import { useEffect, useState } from 'react';
import { Volume2, VolumeX, Users } from 'lucide-react';

interface TitleScreenProps {
  onCreateOrJoin: () => void;
  muted: boolean;
  onToggleMute: () => void;
}

export function TitleScreen({ onCreateOrJoin, muted, onToggleMute }: TitleScreenProps) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onCreateOrJoin();
      } else if (e.key === 'm' || e.key === 'M') {
        onToggleMute();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onCreateOrJoin, onToggleMute]);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#06123B] text-[#F4F7FF]">
      {/* Authentic IPL Royal-Blue Night Stadium Hero */}
      {!imgFailed ? (
        <img
          src="/src/assets/images/ipl_night_hero_1798520671467.jpg"
          alt="Electric royal blue cricket stadium illuminated by golden floodlights at night"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="absolute inset-0 h-full w-full object-cover object-center opacity-95"
        />
      ) : (
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 75% 32%, rgba(244,180,0,0.28), transparent 52%), linear-gradient(120deg, #050E30 0%, #0B2168 58%, #071440 100%)',
          }}
        />
      )}

      {/* Measured royal-blue contrast scrim */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(96deg, rgba(5,14,48,0.95) 0%, rgba(7,20,66,0.82) 40%, rgba(11,30,91,0.18) 76%, rgba(5,14,48,0.45) 100%)',
        }}
      />

      {/* Mute Button */}
      <div className="absolute top-6 right-8 z-20 flex items-center gap-4">
        <button
          onClick={onToggleMute}
          className="flex h-10 w-10 items-center justify-center rounded-md border border-[#F4B400]/30 bg-[#0A1D56]/75 text-[#F4F7FF] transition-colors hover:border-[#F4B400] hover:text-[#FFD166] focus-visible:outline-2 focus-visible:outline-[#F4B400]"
          aria-label={muted ? 'Unmute audio' : 'Mute audio'}
          title={muted ? 'Unmute (M)' : 'Mute (M)'}
        >
          {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
        </button>
      </div>

      {/* Left-Anchored Lockup */}
      <div className="relative z-10 flex h-full max-w-2xl flex-col justify-center px-10 sm:px-14 lg:px-20">
        <div className="mb-5 flex items-center gap-2 text-xs font-medium tracking-[0.12em] text-[#FFD166]">
          <span>Friends Only · No Bots</span>
          <span aria-hidden="true" className="text-white/35">·</span>
          <span>2–10 Players</span>
          <span aria-hidden="true" className="text-white/35">·</span>
          <span>400+ Players</span>
        </div>

        <svg
          viewBox="0 0 540 164"
          className="w-full max-w-[500px] overflow-visible"
          role="img"
          aria-label="IPL Mega Auction"
        >
          <defs>
            <linearGradient id="ipl-gold-wordmark" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#FFE699" />
              <stop offset="50%" stopColor="#F4B400" />
              <stop offset="100%" stopColor="#C48300" />
            </linearGradient>
          </defs>
          <text
            x="0"
            y="62"
            fontFamily="Barlow Condensed, sans-serif"
            fontWeight="700"
            fontSize="74"
            letterSpacing="0.02em"
            fill="#FFFFFF"
          >
            IPL MEGA
          </text>
          <text
            x="0"
            y="128"
            fontFamily="Barlow Condensed, sans-serif"
            fontWeight="700"
            fontSize="78"
            letterSpacing="0.02em"
            fill="url(#ipl-gold-wordmark)"
          >
            AUCTION
          </text>
          <line x1="2" y1="146" x2="112" y2="146" stroke="#F4B400" strokeWidth="3" />
          <text
            x="126"
            y="153"
            fontFamily="IBM Plex Mono, monospace"
            fontWeight="500"
            fontSize="19"
            letterSpacing="0.14em"
            fill="#DCE6FF"
          >
            PREMIER EDITION
          </text>
        </svg>

        <p className="mt-6 max-w-md text-[15px] leading-relaxed text-[#D8E2FF]">
          Create a private invite-code room and bid live against your friends with zero bots. Only
          the friends who join play — minimum 2 owners required to raise the gavel.
        </p>

        <div className="mt-9 flex items-center gap-4">
          <button
            onClick={onCreateOrJoin}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 rounded-md bg-[#F4B400] px-8 py-3.5 text-sm font-semibold tracking-wide text-[#06123B] transition-colors hover:bg-[#FFD166] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFE699]"
          >
            <Users className="h-4 w-4" />
            <span>Create or Join Room</span>
          </button>
        </div>

        <div className="mt-10 text-xs font-mono tracking-wide text-[#B2C4F0]">
          Enter Start · Space Bid · P Pass Lot · Esc Pause · M Mute
        </div>
      </div>
    </div>
  );
}
