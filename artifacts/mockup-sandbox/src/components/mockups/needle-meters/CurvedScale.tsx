import './_group.css';
import type { CSSProperties } from 'react';

const SCALE_START = -150;
const SCALE_SWEEP = 120;
const SCALE_MIN = -48;
const SCALE_MAX = 0;

function polarPoint(cx: number, cy: number, radius: number, angle: number) {
  const radians = (angle * Math.PI) / 180;
  return { x: cx + Math.cos(radians) * radius, y: cy + Math.sin(radians) * radius };
}

function Meter({ peak, clipping }: { peak: number; clipping: boolean }) {
  const boundedPeak = Math.max(SCALE_MIN, Math.min(SCALE_MAX, peak));
  const pct = (boundedPeak - SCALE_MIN) / (SCALE_MAX - SCALE_MIN);
  const needleAngle = SCALE_START + pct * SCALE_SWEEP + 90;
  const cx = 220;
  const cy = 196;
  const ticks = Array.from({ length: 25 }, (_, index) => {
    const angle = SCALE_START + (SCALE_SWEEP * index) / 24;
    const major = index % 4 === 0;
    const outer = polarPoint(cx, cy, 153, angle);
    const inner = polarPoint(cx, cy, major ? 137 : 144, angle);
    const label = polarPoint(cx, cy, 119, angle);
    const db = SCALE_MIN + (48 * index) / 24;
    return { angle, major, outer, inner, label, db };
  });
  const displayPeak = Number.isFinite(peak) ? peak.toFixed(1) : '-inf';

  return (
    <div className="flex w-full flex-col items-center" data-testid="meter-peak">
      <div className="relative w-full max-w-[360px]">
        <svg viewBox="0 0 440 232" className="block h-auto w-full overflow-visible" role="img" aria-label={`Peak level ${displayPeak} dBFS`}>
          <defs>
            <linearGradient id="arc-band" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="hsl(168 22% 45%)" />
              <stop offset="68%" stopColor="hsl(41 58% 52%)" />
              <stop offset="100%" stopColor="hsl(14 68% 54%)" />
            </linearGradient>
            <filter id="needle-shadow" x="-100%" y="-100%" width="300%" height="300%">
              <feGaussianBlur stdDeviation="2.2" />
            </filter>
          </defs>

          <path
            d={`M ${polarPoint(cx, cy, 153, SCALE_START).x} ${polarPoint(cx, cy, 153, SCALE_START).y} A 153 153 0 0 1 ${polarPoint(cx, cy, 153, SCALE_START + SCALE_SWEEP).x} ${polarPoint(cx, cy, 153, SCALE_START + SCALE_SWEEP).y}`}
            fill="none"
            stroke="hsl(26 12% 18%)"
            strokeWidth="8"
            strokeLinecap="round"
          />
          <path
            d={`M ${polarPoint(cx, cy, 153, SCALE_START).x} ${polarPoint(cx, cy, 153, SCALE_START).y} A 153 153 0 0 1 ${polarPoint(cx, cy, 153, SCALE_START + SCALE_SWEEP).x} ${polarPoint(cx, cy, 153, SCALE_START + SCALE_SWEEP).y}`}
            fill="none"
            stroke="url(#arc-band)"
            strokeWidth="2.5"
            strokeLinecap="round"
            opacity="0.95"
          />

          {ticks.map(({ angle, major, outer, inner, label, db }) => (
            <g key={angle}>
              <line
                x1={inner.x}
                y1={inner.y}
                x2={outer.x}
                y2={outer.y}
                stroke={major ? 'hsl(38 38% 70%)' : 'hsl(32 14% 38%)'}
                strokeWidth={major ? 1.4 : 0.8}
                opacity={major ? 0.92 : 0.75}
              />
              {major && (
                <text
                  x={label.x}
                  y={label.y + 3}
                  textAnchor="middle"
                  className="mono"
                  fill="hsl(32 14% 55%)"
                  fontSize="9"
                >
                  {db === 0 ? '0' : db}
                </text>
              )}
            </g>
          ))}

          <text x="43" y="169" className="mono" fill="hsl(32 14% 44%)" fontSize="8" letterSpacing="1.5">dBFS</text>
          <text x="365" y="169" className="mono" fill="hsl(14 68% 57%)" fontSize="8" letterSpacing="1.2">HOT</text>

          <g
            className="arc-needle"
            style={{ '--needle-angle': `${needleAngle}deg` } as CSSProperties}
          >
            <line x1={cx} y1={cy} x2={cx} y2="66" stroke="hsl(14 68% 54% / 35%)" strokeWidth="7" strokeLinecap="round" filter="url(#needle-shadow)" />
            <line x1={cx} y1={cy} x2={cx} y2="66" stroke="hsl(14 68% 54%)" strokeWidth="2.4" strokeLinecap="round" />
            <circle cx={cx} cy={cy} r="8" fill="hsl(26 12% 14%)" stroke="hsl(32 14% 48%)" strokeWidth="1.3" />
            <circle cx={cx} cy={cy} r="2.7" fill="hsl(14 68% 58%)" />
          </g>
        </svg>
      </div>

      <div className="-mt-1 flex w-full items-end justify-between border-t border-[hsl(26_14%_18%)] pt-3">
        <div className="flex flex-col gap-0.5">
          <span className="mono text-[8px] uppercase tracking-[.2em] text-[hsl(32_14%_48%)]">Peak hold</span>
          <span className="mono text-[25px] leading-none tracking-[-.08em] text-[hsl(38_38%_84%)]">
            {displayPeak}<span className="ml-1.5 text-[11px] tracking-normal text-[hsl(32_14%_55%)]">dBFS</span>
          </span>
        </div>
        <span
          className={`mono rounded-sm px-2 py-1 text-[9px] tracking-[.13em] ${
            clipping
              ? 'bg-[hsl(var(--destructive))] text-white'
              : 'border border-[hsl(26_12%_24%)] bg-[hsl(var(--muted))] text-[hsl(32_14%_55%)]'
          }`}
          data-testid="status-clip"
          aria-label={clipping ? 'Clipping detected' : 'No clipping'}
        >
          CLIP
        </span>
      </div>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Space+Mono:wght@400;700&display=swap');
        @keyframes needle-hunt {
          0%, 100% { transform: rotate(calc(var(--needle-angle) - .45deg)); }
          50% { transform: rotate(calc(var(--needle-angle) + .45deg)); }
        }
        .arc-needle {
          transform-box: view-box;
          transform-origin: 220px 196px;
          animation: needle-hunt 1.6s ease-in-out infinite;
        }
        @media (prefers-reduced-motion: reduce) {
          .arc-needle { animation: none; }
        }
      `}</style>
    </div>
  );
}

export function CurvedScale() {
  return (
    <div className="flex min-h-[300px] w-full items-center justify-center p-3" style={{ background: 'hsl(24 16% 7%)' }}>
      <div
        className="w-full max-w-[440px] overflow-hidden rounded-lg border px-5 pb-3 pt-3"
        style={{ background: 'hsl(24 15% 10%)', borderColor: 'hsl(26 14% 18%)' }}
      >
        <div className="mb-0 flex items-center justify-between">
          <span className="mono text-[9px] uppercase tracking-[.18em]" style={{ color: 'hsl(32 14% 55%)' }}>Playback peak</span>
          <span className="text-[9px] uppercase tracking-[.16em]" style={{ color: 'hsl(32 14% 38%)' }}>Peak · 1 signal</span>
        </div>
        <Meter peak={-12.4} clipping={false} />
      </div>
    </div>
  );
}
