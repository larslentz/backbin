import './_group.css';

export function NeedleStrip() {
  const peak = -12.4;
  const clipping = false;
  const rangeMin = -48;
  const rangeMax = 0;
  const position = ((peak - rangeMin) / (rangeMax - rangeMin)) * 100;
  const ticks = [-48, -42, -36, -30, -24, -18, -12, -6, 0];

  return (
    <div
      className="min-h-screen flex items-center justify-center p-8"
      style={{ background: 'hsl(24 16% 7%)' }}
    >
      <style>{`
        @keyframes strip-needle-drift {
          0%, 100% { transform: translateX(-1.5px) rotate(-0.22deg); }
          50% { transform: translateX(1.5px) rotate(0.22deg); }
        }
        .strip-needle {
          animation: strip-needle-drift 1.8s ease-in-out infinite;
          transform-origin: center bottom;
        }
      `}</style>
      <section
        className="w-full max-w-[440px] rounded-lg border p-5"
        style={{
          background: 'hsl(24 15% 10%)',
          borderColor: 'hsl(26 14% 18%)',
          boxShadow: '0 18px 54px hsl(24 20% 3% / .42), inset 0 1px hsl(38 38% 84% / .025)',
        }}
        aria-label="Playback peak meter"
      >
        <div className="flex items-center justify-between gap-4">
          <span
            className="mono text-[9px] uppercase tracking-[.18em] whitespace-nowrap"
            style={{ color: 'hsl(32 14% 55%)' }}
          >
            Playback peak
          </span>
          <div
            className="flex items-center gap-2 min-w-[150px]"
            data-testid="meter-peak"
            aria-label={`Peak ${peak.toFixed(1)} dBFS`}
          >
            <span
              className="mono text-[11px] w-16 text-right tabular-nums"
              style={{ color: 'hsl(var(--foreground))' }}
            >
              {peak.toFixed(1)} dB
            </span>
            <span
              className={`mono text-[10px] px-1.5 py-0.5 rounded-sm ${clipping ? 'bg-[hsl(var(--destructive))] text-white' : 'bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))]'}`}
              data-testid="status-clip"
              aria-label={clipping ? 'Clipping detected' : 'No clipping'}
            >
              CLIP
            </span>
          </div>
        </div>

        <div className="mt-5">
          <div
            className="relative h-[92px] overflow-hidden rounded-[5px] border px-3 pt-3"
            style={{
              background: 'linear-gradient(180deg, hsl(26 18% 13%), hsl(24 18% 9%))',
              borderColor: 'hsl(26 14% 20%)',
              boxShadow: 'inset 0 2px 8px hsl(24 20% 3% / .6), inset 0 1px hsl(38 38% 84% / .035)',
            }}
          >
            <div
              className="absolute inset-x-3 top-[25px] h-[2px] rounded-full"
              style={{
                background: 'linear-gradient(90deg, hsl(168 22% 45%) 0%, hsl(168 22% 45%) 54%, hsl(41 58% 52%) 76%, hsl(14 68% 54%) 100%)',
                opacity: 0.75,
              }}
            />
            {ticks.map((tick) => {
              const tickPosition = ((tick - rangeMin) / (rangeMax - rangeMin)) * 100;
              return (
                <div
                  key={tick}
                  className="absolute top-[19px] flex flex-col items-center"
                  style={{ left: `calc(12px + (100% - 24px) * ${tickPosition / 100})` }}
                >
                  <span
                    className="h-[12px] w-px"
                    style={{
                      background: tick >= -12 ? 'hsl(14 50% 50% / .72)' : 'hsl(32 14% 47% / .72)',
                    }}
                  />
                  <span
                    className="mono mt-2 text-[8px] tabular-nums"
                    style={{ color: tick >= -12 ? 'hsl(14 50% 65%)' : 'hsl(32 14% 47%)' }}
                  >
                    {tick}
                  </span>
                </div>
              );
            })}
            <div
              className="strip-needle absolute top-[9px] z-10 h-[28px] w-[2px] rounded-full"
              style={{
                left: `calc(12px + (100% - 24px) * ${position / 100})`,
                background: 'hsl(41 58% 66%)',
                boxShadow: '0 0 5px hsl(41 58% 52% / .28)',
              }}
            >
              <span
                className="absolute -top-[2px] -left-[2px] h-[6px] w-[6px] rounded-full"
                style={{ background: 'hsl(41 58% 66%)' }}
              />
            </div>
            <span
              className="absolute bottom-[7px] right-3 mono text-[7px] uppercase tracking-[.16em]"
              style={{ color: 'hsl(32 14% 42%)' }}
            >
              dBFS · PEAK
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}
