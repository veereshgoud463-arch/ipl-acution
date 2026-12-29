import { useState } from 'react';
import { BookOpen, CheckCircle2, RotateCcw, Trophy, AlertTriangle } from 'lucide-react';
import type { AuctionMode, TeamId, TeamState } from '../types';
import { OVERSEAS_MAX, SQUAD_MAX, SQUAD_MIN, TOTAL_MEGA_PURSE, XI_OVERSEAS_MAX } from '../types';
import { formatCr, getSquadCounts, getSquadEvaluation, roundCr } from '../engine/auctionEngine';
import { TeamCrest } from './TeamCrest';
import { PlayerAvatar } from './PlayerPortrait';
import { IplRulesModal } from './IplRulesModal';

interface SummaryScreenProps {
  teams: TeamState[];
  userTeamId: TeamId;
  mode: AuctionMode;
  isHost: boolean;
  onPlayAgain: () => void;
  onBackToLobby: () => void;
}

export function SummaryScreen({
  teams,
  userTeamId,
  mode,
  isHost,
  onPlayAgain,
  onBackToLobby,
}: SummaryScreenProps) {
  const [inspectTeamId, setInspectTeamId] = useState<TeamId>(userTeamId);
  const [bgFailed, setBgFailed] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);

  const rankedTeams = [...teams]
    .map((t) => ({ team: t, eval: getSquadEvaluation(t) }))
    .sort((a, b) => b.eval.squadRating - a.eval.squadRating);

  const inspected = rankedTeams.find((r) => r.team.id === inspectTeamId) ?? rankedTeams[0];
  const userRank = Math.max(1, rankedTeams.findIndex((r) => r.team.id === userTeamId) + 1);
  const userEval = rankedTeams.find((r) => r.team.id === userTeamId) ?? rankedTeams[0];
  const userCounts = getSquadCounts(userEval.team);

  const topBuys = teams
    .flatMap((t) =>
      t.squad
        .filter((e) => e.acquiredVia !== 'RETAINED')
        .map((e) => ({ team: t, entry: e }))
    )
    .sort((a, b) => b.entry.priceCr - a.entry.priceCr)
    .slice(0, 6);

  const bestSteals = teams
    .flatMap((t) =>
      t.squad
        .filter((e) => e.acquiredVia !== 'RETAINED')
        .map((e) => ({
          team: t,
          entry: e,
          valueGap: roundCr(e.player.marketValueCr - e.priceCr),
        }))
    )
    .sort((a, b) => b.valueGap - a.valueGap)
    .slice(0, 5);

  return (
    <div className="relative min-h-screen w-full overflow-x-hidden bg-[#06123B] text-[#F4F7FF]">
      {!bgFailed && (
        <img
          src="/src/assets/images/ipl_broadcast_backdrop_1798520671269.jpg"
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setBgFailed(true)}
          className="fixed inset-0 h-full w-full object-cover opacity-35"
        />
      )}

      <div className="relative z-10 mx-auto max-w-6xl px-6 py-8 lg:px-10">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#F4B400]/30 pb-6">
          <div className="flex items-center gap-4">
            <TeamCrest teamId={userEval.team.id} size={56} />
            <div>
              <div className="flex items-center gap-2 text-xs text-[#FFD166]">
                <span>Auction Complete</span>
                <span aria-hidden="true">·</span>
                <span>{mode === 'OPEN_MEGA' ? 'Open Mega Pool' : 'Retentions & RTM'}</span>
                <span aria-hidden="true">·</span>
                <span>Rank #{userRank} of {teams.length}</span>
              </div>
              <h1
                className="mt-1 text-4xl font-bold tracking-tight text-white"
                style={{ fontFamily: 'Barlow Condensed, sans-serif' }}
              >
                {userEval.team.name} Report
              </h1>
              <p className="mt-1 text-sm text-[#C3D2F6]">{userEval.eval.balanceNote}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={() => setRulesOpen(true)}
              className="flex items-center gap-1.5 rounded-md border border-[#F4B400]/45 bg-[#F4B400]/12 px-4 py-2.5 text-sm font-medium text-[#FFD166] transition-colors hover:bg-[#F4B400]/22"
            >
              <BookOpen className="h-4 w-4" />
              <span>IPL Rules</span>
            </button>
            <button
              onClick={onBackToLobby}
              className="rounded-md border border-white/20 bg-white/8 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:border-white/35"
            >
              {isHost ? 'Back to Lobby' : 'Leave Room'}
            </button>
            {isHost && (
              <button
                onClick={onPlayAgain}
                className="flex items-center gap-2 rounded-md bg-[#F4B400] px-6 py-2.5 text-sm font-semibold text-[#06123B] transition-colors hover:bg-[#FFD166]"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Play Again</span>
              </button>
            )}
          </div>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div className="rounded-lg border border-white/15 bg-[#0A1D56]/92 p-4">
            <div className="text-xs text-[#B2C4F0]">Squad Grade</div>
            <div className="mt-1 flex items-baseline gap-2">
              <span
                className="text-4xl font-bold text-[#FFD166]"
                style={{ fontFamily: 'Barlow Condensed, sans-serif' }}
              >
                {userEval.eval.grade}
              </span>
              <span className="font-mono text-sm tabular-nums text-[#DCE6FF]">
                {userEval.eval.squadRating}
              </span>
            </div>
          </div>
          <div className="rounded-lg border border-white/15 bg-[#0A1D56]/92 p-4">
            <div className="text-xs text-[#B2C4F0]">Best Playing XI Rating</div>
            <div className="mt-1 font-mono text-3xl font-semibold tabular-nums text-white">
              {userEval.eval.xiRating}
            </div>
          </div>
          <div className="rounded-lg border border-white/15 bg-[#0A1D56]/92 p-4">
            <div className="text-xs text-[#B2C4F0]">Purse Spent</div>
            <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-white">
              {formatCr(roundCr(TOTAL_MEGA_PURSE - userEval.team.purseCr))}
            </div>
            <div className="mt-0.5 text-[11px] font-mono text-[#B2C4F0]">
              {formatCr(userEval.team.purseCr)} left
            </div>
          </div>
          <div className="rounded-lg border border-white/15 bg-[#0A1D56]/92 p-4">
            <div className="text-xs text-[#B2C4F0]">Squad Size</div>
            <div className="mt-1 font-mono text-3xl font-semibold tabular-nums text-white">
              {userCounts.total}
            </div>
            <div className="mt-0.5 text-[11px] text-[#B2C4F0]">
              {userCounts.indian} IND · {userCounts.overseas} OS
            </div>
          </div>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Trophy className="h-4 w-4 text-[#F4B400]" />
              <span>Friends Power Rankings</span>
            </div>
            <div className="divide-y divide-white/10 rounded-lg border border-white/15 bg-[#0A1D56]/92">
              {rankedTeams.map((item, idx) => {
                const active = item.team.id === inspectTeamId;
                return (
                  <button
                    key={item.team.id}
                    onClick={() => setInspectTeamId(item.team.id)}
                    className={`flex w-full items-center justify-between px-4 py-3 text-left transition-colors ${
                      active ? 'bg-[#143082]' : 'hover:bg-white/6'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span className="w-5 font-mono text-xs tabular-nums text-[#B2C4F0]">
                        {idx + 1}.
                      </span>
                      <TeamCrest teamId={item.team.id} size={28} />
                      <div>
                        <div className="text-sm font-medium text-white">
                          {item.team.name}
                          {item.team.id === userTeamId && (
                            <span className="ml-1.5 text-xs text-[#FFD166]">(You)</span>
                          )}
                        </div>
                        <div className="font-mono text-[11px] text-[#B2C4F0]">
                          {item.team.squad.length} players · {formatCr(item.team.purseCr)} left
                        </div>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-mono text-sm font-semibold tabular-nums text-[#FFD166]">
                        {item.eval.grade}
                      </div>
                      <div className="font-mono text-[11px] tabular-nums text-[#DCE6FF]">
                        {item.eval.squadRating}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-4 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <TeamCrest teamId={inspected.team.id} size={26} />
                <span className="text-sm font-semibold text-white">
                  {inspected.team.name} — Best Playing XI
                </span>
              </div>
              <span className="font-mono text-xs text-[#B2C4F0]">
                Avg Rating {inspected.eval.xiRating} · OS {inspected.eval.xiOverseas}/{XI_OVERSEAS_MAX}
              </span>
            </div>

            {(() => {
              const c = getSquadCounts(inspected.team);
              const squadOk = c.total >= SQUAD_MIN && c.total <= SQUAD_MAX;
              const osSquadOk = c.overseas <= OVERSEAS_MAX;
              const osXiOk = inspected.eval.xiOverseas <= XI_OVERSEAS_MAX;
              return (
                <div className="grid grid-cols-3 gap-2 rounded-lg border border-white/12 bg-[#06123B]/80 px-3.5 py-2.5 text-[11px]">
                  <div className="flex items-center gap-1.5">
                    {squadOk ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#34D399]" />
                    ) : (
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#FFD166]" />
                    )}
                    <span className="text-[#DCE6FF]">
                      Squad {c.total} ({SQUAD_MIN}–{SQUAD_MAX})
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {osSquadOk ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#34D399]" />
                    ) : (
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#FDA4AF]" />
                    )}
                    <span className="text-[#DCE6FF]">
                      Squad OS {c.overseas}/{OVERSEAS_MAX}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {osXiOk ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#34D399]" />
                    ) : (
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#FDA4AF]" />
                    )}
                    <span className="text-[#DCE6FF]">
                      XI OS {inspected.eval.xiOverseas}/{XI_OVERSEAS_MAX}
                    </span>
                  </div>
                </div>
              );
            })()}

            <div className="overflow-hidden rounded-lg border border-white/15 bg-[#0A1D56]/92">
              {inspected.eval.xi.length === 0 ? (
                <div className="p-8 text-center text-sm text-[#B2C4F0]">
                  No players acquired for this franchise.
                </div>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-white/12 bg-[#06123B] text-[#B2C4F0]">
                    <tr>
                      <th className="px-4 py-2.5 font-medium">#</th>
                      <th className="px-4 py-2.5 font-medium">Player</th>
                      <th className="px-4 py-2.5 font-medium">Role</th>
                      <th className="px-4 py-2.5 font-medium text-right">Rating</th>
                      <th className="px-4 py-2.5 font-medium text-right">Price</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/8">
                    {inspected.eval.xi.map((e, i) => (
                      <tr key={e.player.id} className="hover:bg-white/4">
                        <td className="px-4 py-2.5 font-mono tabular-nums text-[#B2C4F0]">
                          {i + 1}
                        </td>
                        <td className="px-4 py-2.5 font-medium text-white">
                          <div className="flex items-center gap-2.5">
                            <PlayerAvatar name={e.player.name} role={e.player.role} size={26} />
                            <span>
                              {e.player.name}
                              {e.player.isOverseas && (
                                <span className="ml-1.5 text-[10px] text-[#93C5FD]">OS</span>
                              )}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-2.5 text-[#DCE6FF]">
                          {e.player.role} · {e.player.country}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-white">
                          {e.player.rating}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#FFD166]">
                          {formatCr(e.priceCr)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 pt-2 sm:grid-cols-2">
              <div className="rounded-lg border border-white/15 bg-[#0A1D56]/92 p-4">
                <div className="mb-3 text-xs font-semibold text-[#FFD166]">Top Auction Signings</div>
                {topBuys.length === 0 ? (
                  <div className="text-xs text-[#B2C4F0]">No auction purchases yet.</div>
                ) : (
                  <div className="divide-y divide-white/8">
                    {topBuys.map((b) => (
                      <div key={b.entry.player.id} className="flex items-center justify-between py-2 text-xs">
                        <div className="flex min-w-0 items-center gap-2">
                          <TeamCrest teamId={b.team.id} size={18} />
                          <span className="truncate text-white">{b.entry.player.name}</span>
                        </div>
                        <span className="font-mono font-semibold tabular-nums text-[#FFD166]">
                          {formatCr(b.entry.priceCr)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-lg border border-white/15 bg-[#0A1D56]/92 p-4">
                <div className="mb-3 text-xs font-semibold text-[#34D399]">Biggest Value Steals</div>
                {bestSteals.length === 0 ? (
                  <div className="text-xs text-[#B2C4F0]">No auction purchases yet.</div>
                ) : (
                  <div className="divide-y divide-white/8">
                    {bestSteals.map((b) => (
                      <div key={b.entry.player.id} className="flex items-center justify-between py-2 text-xs">
                        <div className="flex min-w-0 items-center gap-2">
                          <TeamCrest teamId={b.team.id} size={18} />
                          <span className="truncate text-white">{b.entry.player.name}</span>
                        </div>
                        <span className="font-mono tabular-nums text-[#34D399]">
                          {b.valueGap >= 0 ? `Saved ${formatCr(b.valueGap)}` : formatCr(b.entry.priceCr)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
      <IplRulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} />
    </div>
  );
}
