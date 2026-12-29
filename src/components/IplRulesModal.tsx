import { BookOpen, ShieldCheck, X } from 'lucide-react';
import { IPL_RULES, OVERSEAS_MAX, SQUAD_MAX, SQUAD_MIN, TOTAL_MEGA_PURSE, XI_OVERSEAS_MAX } from '../types';

interface IplRulesModalProps {
  open: boolean;
  onClose: () => void;
}

export function IplRulesModal({ open, onClose }: IplRulesModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#030A24]/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ipl-rules-title"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-xl overflow-hidden rounded-xl border border-[#F4B400]/50 bg-[#0A1D56] text-[#F4F7FF] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="h-1 w-full bg-gradient-to-r from-transparent via-[#F4B400] to-transparent" />
        <div className="flex items-center justify-between border-b border-white/12 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-md border border-[#F4B400]/45 bg-[#F4B400]/15 text-[#FFD166]">
              <BookOpen className="h-4 w-4" />
            </div>
            <div>
              <h2
                id="ipl-rules-title"
                className="text-xl font-bold tracking-wide text-white"
                style={{ fontFamily: 'Barlow Condensed, sans-serif' }}
              >
                Official IPL Auction Rules
              </h2>
              <p className="text-[11px] text-[#C3D2F6]">
                Enforced live across every franchise in this room
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded border border-white/15 bg-[#06123B] text-[#DCE6FF] transition-colors hover:border-[#F4B400] hover:text-white"
            aria-label="Close rules"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Key rule highlights row */}
        <div className="grid grid-cols-2 gap-2 border-b border-white/12 bg-[#06123B]/70 px-5 py-3 sm:grid-cols-4">
          <div>
            <div className="text-[10px] text-[#B2C4F0]">Squad Size</div>
            <div className="font-mono text-sm font-bold text-[#FFD166]">
              {SQUAD_MIN}–{SQUAD_MAX}
            </div>
          </div>
          <div>
            <div className="text-[10px] text-[#B2C4F0]">Overseas Squad</div>
            <div className="font-mono text-sm font-bold text-white">Max {OVERSEAS_MAX}</div>
          </div>
          <div>
            <div className="text-[10px] text-[#B2C4F0]">Overseas in XI</div>
            <div className="font-mono text-sm font-bold text-white">Max {XI_OVERSEAS_MAX}</div>
          </div>
          <div>
            <div className="text-[10px] text-[#B2C4F0]">Franchise Purse</div>
            <div className="font-mono text-sm font-bold text-[#FFD166]">₹{TOTAL_MEGA_PURSE} Cr</div>
          </div>
        </div>

        <div className="max-h-[60vh] divide-y divide-white/10 overflow-y-auto px-5 py-2 auction-scroll">
          {IPL_RULES.map((rule) => (
            <div key={rule.title} className="flex items-start gap-3 py-3">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#34D399]" />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white">{rule.title}</div>
                <p className="mt-0.5 text-xs leading-relaxed text-[#C3D2F6]">{rule.detail}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="flex justify-end border-t border-white/12 bg-[#06123B]/80 px-5 py-3">
          <button
            onClick={onClose}
            className="rounded-md bg-[#F4B400] px-5 py-2 text-xs font-semibold text-[#06123B] transition-colors hover:bg-[#FFD166]"
          >
            Got It
          </button>
        </div>
      </div>
    </div>
  );
}
