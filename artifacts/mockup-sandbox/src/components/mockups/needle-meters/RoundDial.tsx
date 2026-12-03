import './_group.css';

function pointOnArc(cx: number, cy: number, radius: number, degrees: number) {
  const radians = (degrees * Math.PI) / 180;
  return {
    x: cx + radius * Math.cos(radians),
    y: cy + radius * Math.sin(radians),
  };
}

function arcPath(start: number, end: number, radius: number) {
  const from = pointOnArc(130, 140, radius, start);
  const to = pointOnArc(130, 140, radius, end);
  const largeArc = Math.abs(end - start) > 180 ? 1 : 0;
  return `M ${from.x} ${from.y} A ${radius} ${radius} 0 ${largeArc} 1 ${to.x} ${to.y}`;
}

export function RoundDial() {
  const peak = -12.4;
  const clipping = false;
  const range = 48;
  const value = Math.max(0, Math.min(1, (peak + range) / range));
  const needleAngle = -150 + value * 120;
  const needleRotation = needleAngle + 90;
  const ticks = Array.from({ length: 25 }, (_, index) => {
    const angle = -150 + (index / 24) * 120;
    const major = index % 6 === 0;
    const inner = pointOnArc(130, 140, major ? 82 : 88, angle);
    const outer = pointOnArc(130, 140, 96, angle);
    return { angle, major, inner, outer };
  });
  const labels = [
    { text: '-48', angle: -150 },
    { text: '-36', angle: -120 },
    { text: '-24', angle: -90 },
    { text: '-12', angle: -60 },
    { text: '0', angle: -30 },
  ].map((label) => ({
    ...label,
    ...pointOnArc(130, 140, 67, label.angle),
  }));

  return (
    <main
      className="flex min-h-[300px] w-full items-center justify-center p-5"
      style={{ background: 'hsl(24 16% 7%)' }}
    >
      <section
        className="relative flex h-[260px] w-full max-w-[440px] items-center justify-center overflow-hidden rounded-lg border"
        style={{
          background: 'hsl(24 15% 10%)',
          borderColor: 'hsl(26 14% 18%)',
          boxShadow: 'inset 0 1px 0 hsl(32 18% 15%), 0 14px 36px hsl(24 22% 3% / .24)',
        }}
        aria-label="Playback peak meter"
      >
        <div
          className="absolute inset-x-0 top-0 flex items-center justify-between px-5 pt-4"
          data-testid="meter-peak"
        >
          <div className="flex items-center gap-2">
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ background: 'hsl(168 22% 45%)', boxShadow: '0 0 8px hsl(168 22% 45% / .45)' }}
            />
            <span
              className="mono text-[9px] uppercase tracking-[.18em]"
              style={{ color: 'hsl(32 14% 55%)' }}
            >
              Playback peak
            </span>
          </div>
          <span
            className={`mono rounded-sm px-1.5 py-0.5 text-[10px] ${
              clipping ? 'bg-[hsl(var(--destructive))] text-white' : 'bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))]'
            }`}
            data-testid="status-clip"
            aria-label={clipping ? 'Clipping detected' : 'No clipping'}
          >
            CLIP
          </span>
        </div>

        <div className="relative mt-3 flex h-[218px] w-[270px] items-center justify-center">
          <svg
            className="absolute inset-0 h-full w-full"
            viewBox="0 0 260 210"
            role="img"
            aria-label="Single-channel peak scale from minus 48 to zero dBFS"
          >
            <defs>
              <linearGradient id="dial-scale" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="hsl(168 22% 45%)" />
                <stop offset="74%" stopColor="hsl(41 58% 52%)" />
                <stop offset="100%" stopColor="hsl(14 68% 54%)" />
              </linearGradient>
              <filter id="dial-shadow" x="-30%" y="-30%" width="160%" height="160%">
                <feGaussianBlur stdDeviation="2" />
              </filter>
            </defs>
            <path d={arcPath(-150, -30, 105)} fill="none" stroke="hsl(26 12% 14%)" strokeWidth="10" strokeLinecap="round" />
            <path d={arcPath(-150, -30, 105)} fill="none" stroke="url(#dial-scale)" strokeWidth="2" strokeLinecap="round" opacity=".78" />
            {ticks.map((tick, index) => (
              <line
                key={index}
                x1={tick.inner.x}
                y1={tick.inner.y}
                x2={tick.outer.x}
                y2={tick.outer.y}
                stroke={tick.major ? 'hsl(38 30% 72%)' : 'hsl(32 14% 43%)'}
                strokeWidth={tick.major ? 1.5 : 0.8}
                opacity={tick.major ? 0.9 : 0.55}
              />
            ))}
            {labels.map((label) => (
              <text
                key={label.text}
                x={label.x}
                y={label.y + 3}
                textAnchor="middle"
                fill="hsl(32 14% 55%)"
                fontFamily="'Space Mono', monospace"
                fontSize="9"
              >
                {label.text}
              </text>
            ))}
            <g
              className="round-dial-needle"
              style={{ transformOrigin: '130px 140px', transform: `rotate(${needleRotation}deg)` }}
            >
              <line
                x1="130"
                y1="140"
                x2="130"
                y2="59"
                stroke="hsl(14 68% 54% / .42)"
                strokeWidth="5"
                strokeLinecap="round"
                filter="url(#dial-shadow)"
              />
              <line
                x1="130"
                y1="140"
                x2="130"
                y2="59"
                stroke="hsl(14 68% 62%)"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
            </g>
            <circle cx="130" cy="140" r="8" fill="hsl(26 12% 16%)" stroke="hsl(32 18% 35%)" strokeWidth="1" />
            <circle cx="130" cy="140" r="3.5" fill="hsl(38 38% 76%)" />
          </svg>
          <div className="absolute bottom-[8px] flex flex-col items-center">
            <span className="mono text-[23px] leading-none tracking-[-.07em]" style={{ color: 'hsl(38 38% 84%)' }}>
              {Number.isFinite(peak) ? peak.toFixed(1) : '-inf'}
              <span className="ml-1 text-[11px] tracking-normal" style={{ color: 'hsl(32 14% 55%)' }}>dBFS</span>
            </span>
            <span
              className="mt-2 text-[8px] uppercase tracking-[.2em]"
              style={{ color: 'hsl(32 14% 45%)', fontFamily: 'Figtree, sans-serif' }}
            >
              Peak hold
            </span>
          </div>
        </div>
        <span
          className="absolute bottom-4 left-5 mono text-[8px] tracking-[.13em]"
          style={{ color: 'hsl(32 14% 40%)' }}
        >
          dBFS
        </span>
        <span
          className="absolute bottom-4 right-5 mono text-[8px] tracking-[.13em]"
          style={{ color: 'hsl(32 14% 40%)' }}
        >
          1 SIGNAL
        </span>
      </section>
      <style>{`
        @keyframes round-dial-sway {
          0%, 100% { transform: rotate(${needleRotation - 0.7}deg); }
          50% { transform: rotate(${needleRotation + 0.8}deg); }
        }
        .round-dial-needle {
          animation: round-dial-sway 2.8s ease-in-out infinite;
        }
        @media (prefers-reduced-motion: reduce) {
          .round-dial-needle { animation: none; }
        }
      `}</style>
    </main>
  );
}
