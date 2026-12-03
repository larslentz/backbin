import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import type {WaveformOverview} from '../audio/waveform';

export function fmt(s: number) {
  if (!isFinite(s) || s < 0) s = 0;
  const m = Math.floor(s / 60);
  const r = Math.floor(s % 60);
  return `${m}:${r.toString().padStart(2, '0')}`;
}

export function Record({ spinning, size = 64, label = 'B' }: { spinning: boolean; size?: number; label?: string }) {
  return (
    <div
      className={`record ${spinning ? 'on' : ''} relative shrink-0 rounded-full`}
      style={{
        width: size,
        height: size,
        background:
          'repeating-radial-gradient(circle, hsl(24 10% 6%) 0 1.5px, hsl(24 8% 11%) 1.5px 3px)',
        boxShadow: '0 6px 24px hsl(0 0% 0% / .5), inset 0 0 0 1px hsl(30 10% 20%)',
      }}
      data-testid="img-record"
    >
      <div
        className="absolute inset-0 rounded-full"
        style={{ background: 'conic-gradient(from 30deg, transparent 0 20%, hsl(38 40% 80%/.12) 25%, transparent 30% 70%, hsl(38 40% 80%/.08) 75%, transparent 80%)' }}
      />
      <div
        className="absolute rounded-full flex items-center justify-center font-black"
        style={{
          inset: '32%',
          background: 'hsl(14 68% 54%)',
          color: 'hsl(24 20% 10%)',
          fontSize: size * 0.12,
        }}
      >
        {label}
        <span className="absolute rounded-full" style={{ width: 4, height: 4, background: 'hsl(24 16% 7%)' }} />
      </div>
    </div>
  );
}

function peaks(buf: AudioBuffer | WaveformOverview | null, n: number) {
  if (!buf) return null;
  if ('peaks' in buf) return buf.peaks;
  const chs = Array.from({ length: buf.numberOfChannels }, (_, i) => buf.getChannelData(i));
  const len = buf.length;
  const step = Math.max(1, Math.floor(len / n));
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let m = 0;
    const start = i * step;
    const end = Math.min(len, start + step);
    const inc = Math.max(1, Math.floor((end - start) / 400));
    for (let j = start; j < end; j += inc) {
      for (const c of chs) {
        const v = Math.abs(c[j]);
        if (v > m) m = v;
      }
    }
    out[i] = m;
  }
  return out;
}

export function Waveform({
  buffer,
  label,
  active,
  position,
  duration,
  onSeek,
  color,
  testId,
  pendingLabel = 'rendering…',
}: {
  buffer: AudioBuffer | WaveformOverview | null;
  label: string;
  active: boolean;
  position: number;
  duration: number;
  onSeek: (s: number) => void;
  color: string;
  testId: string;
  pendingLabel?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const data = useMemo(() => peaks(buffer, 900), [buffer]);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const draw = () => {
      const dpr = window.devicePixelRatio || 1;
      const w = c.clientWidth;
      const h = c.clientHeight;
      c.width = w * dpr;
      c.height = h * dpr;
      const ctx = c.getContext('2d');
      if (!ctx) return;
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = 'hsla(30,14%,30%,.35)';
      ctx.fillRect(0, h / 2, w, 1);
      if (!data) return;
      const bars = Math.floor(w / 3);
      const prog = duration > 0 ? position / duration : 0;
      for (let i = 0; i < bars; i++) {
        const v = data[Math.floor((i / bars) * data.length)] || 0;
        const bh = Math.max(1, v * (h - 6));
        const played = i / bars < prog;
        ctx.fillStyle = played ? color : 'hsla(34,20%,50%,.35)';
        ctx.globalAlpha = active ? 1 : 0.55;
        ctx.fillRect(i * 3, (h - bh) / 2, 2, bh);
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = 'hsl(38,38%,84%)';
      ctx.fillRect(Math.floor(prog * w), 0, 1, h);
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(c);
    return () => ro.disconnect();
  }, [data, position, duration, active, color]);

  return (
    <div className="relative">
      <div className="flex items-center justify-between mb-1">
        <span className={`eyebrow ${active ? '!text-[hsl(var(--foreground))]' : ''}`}>
          {active && <span className="inline-block w-1.5 h-1.5 rounded-full mr-2 align-middle" style={{ background: color }} />}
          {label}
        </span>
        {!buffer && <span className="eyebrow">{pendingLabel}</span>}
      </div>
      <canvas
        ref={ref}
        data-testid={testId}
        className="w-full h-20 md:h-24 cursor-pointer rounded-md bg-[hsl(var(--muted)/.5)]"
        onClick={(e) => {
          if (!duration) return;
          const r = e.currentTarget.getBoundingClientRect();
          onSeek(((e.clientX - r.left) / r.width) * duration);
        }}
      />
    </div>
  );
}

export function Knob({
  label,
  value,
  min,
  max,
  step,
  unit,
  onChange,
  disabled,
  testId,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  onChange: (v: number) => void;
  disabled?: boolean;
  testId: string;
}) {
  const p = max > min ? ((value - min) / (max - min)) * 100 : 0;
  const dec = step < 1 ? Math.min(3, String(step).split('.')[1]?.length ?? 2) : 0;
  return (
    <label className="block">
      <div className="flex justify-between text-xs mb-0.5">
        <span className="text-[hsl(var(--foreground)/.8)]">{label}</span>
        <span className="mono text-[hsl(var(--muted-foreground))]">
          {value.toFixed(dec)}
          {unit ? ` ${unit}` : ''}
        </span>
      </div>
      <input
        type="range"
        className="knob"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        style={{ ['--p' as string]: `${p}%` }}
        onChange={(e) => onChange(Number(e.target.value))}
        data-testid={testId}
      />
    </label>
  );
}

export function Toggle({ on, onClick, children, testId, title, disabled }: { on: boolean; onClick: () => void; children: ReactNode; testId: string; title?: string; disabled?: boolean }) {
  return (
    <button type="button" title={title} className={`btn ${on ? 'on-chip' : ''}`} onClick={onClick} aria-pressed={on} disabled={disabled} data-testid={testId}>
      {children}
    </button>
  );
}
