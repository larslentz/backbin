import './_group.css';

function Meter({ peak, clipping }: { peak: number; clipping: boolean }) {
  const pct = Math.max(0, Math.min(1, (peak + 48) / 48));
  return (
    <div className="flex items-center gap-2 min-w-[150px]" data-testid="meter-peak">
      <div className="relative flex-1 h-2 rounded-sm bg-[hsl(var(--muted))] overflow-hidden">
        <div className="absolute inset-0 origin-left transition-transform duration-75" style={{ transform: `scaleX(${pct})`, background: 'linear-gradient(90deg,hsl(168 22% 45%),hsl(41 58% 52%) 75%,hsl(14 68% 54%))' }} />
      </div>
      <span className="mono text-[11px] w-16 text-right">{isFinite(peak) ? peak.toFixed(1) : '-inf'} dB</span>
      <span className={`mono text-[10px] px-1.5 py-0.5 rounded-sm ${clipping ? 'bg-[hsl(var(--destructive))] text-white' : 'bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))]'}`} data-testid="status-clip">CLIP</span>
    </div>
  );
}

export function Current() {
  return (
    <div className="min-h-screen flex items-center justify-center p-8" style={{ background: 'hsl(24 16% 7%)' }}>
      <div className="w-full max-w-[440px] rounded-lg border p-5" style={{ background: 'hsl(24 15% 10%)', borderColor: 'hsl(26 14% 18%)' }}>
        <div className="flex items-center justify-between gap-4">
          <span className="mono text-[9px] uppercase tracking-[.18em]" style={{ color: 'hsl(32 14% 55%)' }}>Playback peak</span>
          <Meter peak={-12.4} clipping={false} />
        </div>
      </div>
    </div>
  );
}
