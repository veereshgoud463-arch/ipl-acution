/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { Play, RotateCcw, Users } from 'lucide-react';
import { PLAYERS } from './data/players';
import { auctionAudio } from './utils/audio';
import { loadMutedPreference, saveMutedPreference } from './utils/storage';
import { useMultiplayerClient } from './hooks/useMultiplayerClient';
import { TitleScreen } from './components/TitleScreen';
import { MultiplayerLobby } from './components/MultiplayerLobby';
import { AuctionFloor } from './components/AuctionFloor';
import { SummaryScreen } from './components/SummaryScreen';

function getInitialRoomCodeFromUrl(): string {
  try {
    const params = new URLSearchParams(window.location.search);
    return (params.get('room') || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  } catch {
    return '';
  }
}

export default function App() {
  const initialInviteCode = useRef<string>(getInitialRoomCodeFromUrl()).current;
  const [enteredLobby, setEnteredLobby] = useState<boolean>(Boolean(initialInviteCode));
  const [muted, setMuted] = useState<boolean>(() => {
    const m = loadMutedPreference();
    auctionAudio.setMuted(m);
    return m;
  });

  const mp = useMultiplayerClient();

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      auctionAudio.setMuted(next);
      saveMutedPreference(next);
      return next;
    });
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.key === 'm' || e.key === 'M') {
        toggleMute();
        return;
      }

      if (mp.snapshot && mp.myParticipant) {
        if (mp.snapshot.status === 'PLAYING') {
          if (e.key === 'Escape' && mp.myParticipant.isHost) {
            e.preventDefault();
            mp.pauseToggle(true);
          } else if ((e.key === ' ' || e.key === 'Enter') && mp.snapshot.phase === 'BIDDING') {
            e.preventDefault();
            mp.bid(0);
          } else if ((e.key === 'p' || e.key === 'P') && mp.snapshot.phase === 'BIDDING') {
            e.preventDefault();
            mp.passLot();
          }
        } else if (mp.snapshot.status === 'PAUSED' && e.key === 'Escape' && mp.myParticipant.isHost) {
          e.preventDefault();
          mp.pauseToggle(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mp, toggleMute]);

  // Title Screen
  if (!enteredLobby && !mp.snapshot) {
    return (
      <TitleScreen
        onCreateOrJoin={() => setEnteredLobby(true)}
        muted={muted}
        onToggleMute={toggleMute}
      />
    );
  }

  // Create / Join OR Waiting Room Lobby
  if (!mp.snapshot || !mp.myParticipant || mp.snapshot.status === 'LOBBY') {
    return (
      <MultiplayerLobby
        allPlayers={PLAYERS}
        snapshot={mp.snapshot}
        myParticipant={mp.myParticipant}
        connecting={mp.connecting}
        error={mp.error}
        initialJoinCode={initialInviteCode}
        onClearError={mp.clearError}
        onCreateRoom={mp.createRoom}
        onJoinRoom={mp.joinRoom}
        onSelectTeam={mp.selectTeam}
        onSetOptions={mp.setOptions}
        onStartAuction={mp.startAuction}
        onLeaveRoom={() => mp.leaveRoom()}
        onBackToTitle={() => {
          mp.leaveRoom();
          setEnteredLobby(false);
        }}
      />
    );
  }

  // Post-Auction Summary Screen
  if (mp.snapshot.status === 'SUMMARY') {
    return (
      <SummaryScreen
        teams={mp.snapshot.teams}
        userTeamId={mp.myParticipant.teamId}
        mode={mp.snapshot.mode}
        isHost={mp.myParticipant.isHost}
        onPlayAgain={() => mp.restartAuction()}
        onBackToLobby={() => {
          if (mp.myParticipant?.isHost) mp.returnToLobby();
          else {
            mp.leaveRoom();
            setEnteredLobby(false);
          }
        }}
      />
    );
  }

  // Active Friends-Only Auction Floor
  return (
    <>
      <AuctionFloor
        teams={mp.snapshot.teams}
        userTeamId={mp.myParticipant.teamId}
        currentPlayer={mp.snapshot.currentPlayer}
        lotNumber={mp.snapshot.lotNumber}
        totalLots={mp.snapshot.totalLots}
        upcomingPlayers={mp.snapshot.upcomingPlayers}
        unsoldPlayers={mp.snapshot.unsoldPlayers}
        phase={mp.snapshot.phase}
        currentBidCr={mp.snapshot.currentBidCr}
        hasBids={mp.snapshot.hasBids}
        highestBidderId={mp.snapshot.highestBidderId}
        auctioneerCall={mp.snapshot.auctioneerCall}
        timerRatio={mp.snapshot.timerRemainingMs / mp.snapshot.timerDurationMs}
        pendingRtm={mp.snapshot.pendingRtm}
        bidLog={mp.snapshot.bidLog}
        speed={mp.snapshot.speed}
        muted={muted}
        userPassedLot={mp.myParticipant.passedCurrentLot}
        gavelAnimKey={mp.snapshot.gavelAnimKey}
        bidFlashKey={mp.snapshot.bidFlashKey}
        onUserBid={mp.bid}
        onUserPass={mp.passLot}
        onChangeSpeed={(s) => mp.setOptions({ speed: s })}
        onToggleMute={toggleMute}
        onPause={() => mp.pauseToggle(true)}
        onFinishAuction={mp.finishAuction}
        onNextLotNow={mp.nextLot}
        onRtmDecision={mp.rtmDecision}
        onRtmCounterSubmit={mp.rtmCounter}
        onRtmConfirmDecision={mp.rtmConfirm}
        onRunUnsoldRound={mp.runUnsoldRound}
        isUnsoldRound={mp.snapshot.isUnsoldRound}
        roomCode={mp.snapshot.code}
        isHost={mp.myParticipant.isHost}
        participants={mp.snapshot.participants}
        chat={mp.snapshot.chat}
        onSendChat={mp.sendChat}
        slots={mp.snapshot.slots}
        onJumpToSlot={mp.jumpToSlot}
      />

      {/* Pause Overlay */}
      {mp.snapshot.status === 'PAUSED' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#06123B]/80 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-xl border border-[#F4B400]/40 bg-[#0A1D56] p-6 text-center shadow-2xl">
            <h2
              className="text-3xl font-bold text-white"
              style={{ fontFamily: 'Barlow Condensed, sans-serif' }}
            >
              Auction Paused
            </h2>
            <p className="mt-1 text-xs text-[#C3D2F6]">
              Room {mp.snapshot.code} · Lot {Math.min(mp.snapshot.lotNumber, mp.snapshot.totalLots)} of{' '}
              {mp.snapshot.totalLots}
            </p>
            <div className="mt-6 flex flex-col gap-2.5">
              {mp.myParticipant.isHost ? (
                <>
                  <button
                    onClick={() => mp.pauseToggle(false)}
                    className="flex items-center justify-center gap-2 rounded-md bg-[#F4B400] py-3 text-sm font-semibold text-[#06123B] transition-colors hover:bg-[#FFD166]"
                  >
                    <Play className="h-4 w-4" />
                    <span>Resume Auction</span>
                  </button>
                  <button
                    onClick={mp.restartAuction}
                    className="flex items-center justify-center gap-2 rounded-md border border-white/20 bg-white/8 py-3 text-sm font-medium text-white transition-colors hover:bg-white/15"
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>Restart Auction</span>
                  </button>
                  <button
                    onClick={mp.returnToLobby}
                    className="flex items-center justify-center gap-2 rounded-md border border-white/15 bg-transparent py-2.5 text-xs font-medium text-[#C3D2F6] transition-colors hover:text-white"
                  >
                    <Users className="h-3.5 w-3.5" />
                    <span>Back to Waiting Room</span>
                  </button>
                </>
              ) : (
                <div className="py-3 text-sm text-[#DCE6FF]">
                  Waiting for host to resume the auction…
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
