import { useEffect, useRef, useState } from 'react';
import {
  Play, Pause, SkipBack, SkipForward, Repeat, Upload, Dices, Lock, Unlock, Download, Save, Pencil, Trash2,
  FileUp, FileDown, X, Check, Keyboard, ShieldCheck, ChevronDown, Power, AudioLines,
} from 'lucide-react';
import { useBackbin } from '../hooks/useBackbin';
import { BUILTIN_PRESETS, MODULES, ERAS, RPM_OPTIONS, playbackRpm } from '../audio/settings';
import { Record, Waveform, Knob, Toggle, fmt } from '@/components/backbin-ui';

const ACCEPT = '.wav,.mp3,.flac,.aiff,.aif,.m4a,.ogg,audio/*';
const LAST_UPDATED = new Intl.DateTimeFormat(undefined, {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
}).format(new Date(__LAST_UPDATED__));

function Header({ playing }: { playing: boolean }) {
  return (
    <header className="flex items-center justify-between gap-4 py-5">
      <div className="flex items-center gap-4">
        <a href={import.meta.env.BASE_URL} aria-label="Backbin home" className="rounded-full focus-visible:outline-2 focus-visible:outline-offset-4" data-testid="link-home-record">
          <Record spinning={playing} size={52} />
        </a>
        <div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <a href={import.meta.env.BASE_URL} aria-label="Backbin home" className="worn inline-block px-3 py-0.5 -rotate-1 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4" data-testid="link-home">
              <h1 className="text-2xl md:text-3xl font-black tracking-tight uppercase leading-none" data-testid="text-title">Backbin</h1>
            </a>
            <a
              href="https://sleek.bio/larslentz"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="by Lars Lentz (opens in a new tab)"
              className="py-2 text-[11px] text-[hsl(var(--muted-foreground))] underline underline-offset-4 transition-colors hover:text-[hsl(var(--primary))] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[hsl(var(--primary))]"
              data-testid="link-creator"
            >by Lars Lentz</a>
          </div>
          <p className="mono text-[11px] mt-1.5 text-[hsl(var(--muted-foreground))] tracking-wider">Make new sound old.</p>
        </div>
      </div>
      <div className="flex flex-col items-end gap-1">
        <div className="hidden sm:flex items-center gap-2 eyebrow">
          <ShieldCheck className="w-3.5 h-3.5 text-[hsl(var(--chart-3))]" /> Local only
        </div>
        <p className="mono text-[9px] sm:text-[10px] text-[hsl(var(--muted-foreground))] whitespace-nowrap" data-testid="text-last-updated">
          LAST UPDATED: {LAST_UPDATED}
        </p>
      </div>
    </header>
  );
}

function Empty({ b }: { b: ReturnType<typeof useBackbin> }) {
  const input = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const busy = !!b.busy;
  return (
    <section className="grid md:grid-cols-[1.1fr_1fr] gap-10 items-center py-10 md:py-16">
      <div className="rise">
        <p className="eyebrow mb-4">Crate 07 / unsorted / $3.50</p>
        <h2 className="text-4xl md:text-6xl font-black leading-[0.95] tracking-tight">
          Your song, found<br />at the bottom<br /><span className="text-[hsl(var(--primary))]">of the dollar bin.</span>
        </h2>
        <p className="mt-6 max-w-md text-[hsl(var(--muted-foreground))]">
          Drop in a fresh mix. Backbin gives it a past: worn grooves, wandering pitch, warm distortion, and a little dust from the back bin. Everything happens in this tab.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <button className="btn btn-p !px-5 !py-3 !text-sm" onClick={() => input.current?.click()} disabled={busy} data-testid="button-upload">
            <Upload className="w-4 h-4" /> Choose a file.
          </button>
          <button className="btn !px-5 !py-3 !text-sm" onClick={b.loadSampleSession} disabled={busy} data-testid="button-sample-session">
            <AudioLines className="w-4 h-4" /> Try a sample session.
          </button>
        </div>
        <p className="mt-3 max-w-md text-xs text-[hsl(var(--muted-foreground))]" data-testid="sample-session-credit">
          Sample: “Clean Final Chord.mp3,” created with Suno. Copyright owned by Lars Lentz and made available here free of charge for demonstration purposes.
        </p>
        {busy && <Busy b={b} />}
      </div>
      <div
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f) b.loadFile(f); }}
        onClick={() => !busy && input.current?.click()}
        className={`rise relative aspect-square max-w-[420px] w-full mx-auto rounded-xl border-2 border-dashed cursor-pointer flex flex-col items-center justify-center gap-6 transition-colors ${drag ? 'border-[hsl(var(--primary))] bg-[hsl(var(--primary)/.06)]' : 'border-[hsl(var(--border))] hover:border-[hsl(var(--primary)/.5)]'}`}
        style={{ animationDelay: '.15s' }}
        data-testid="dropzone"
      >
        <div className={`transition-transform duration-500 ${drag ? 'scale-105' : ''}`}>
          <Record spinning={drag || busy} size={200} label="DROP" />
        </div>
        <div className="text-center px-6">
          <p className="font-semibold">Drop audio here.</p>
          <p className="mono text-[11px] mt-1 text-[hsl(var(--muted-foreground))]">WAV MP3 FLAC AIFF M4A OGG · up to 15 min</p>
          <p className="text-[11px] mt-1 text-[hsl(var(--muted-foreground))]">Format support depends on your browser's decoder.</p>
        </div>
      </div>
      <input ref={input} type="file" accept={ACCEPT} hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) b.loadFile(f); e.target.value = ''; }} data-testid="input-file" />
    </section>
  );
}

function Busy({ b }: { b: ReturnType<typeof useBackbin> }) {
  return (
    <div className="mt-4 max-w-sm" data-testid="status-busy">
      <div className="flex justify-between mono text-[11px] text-[hsl(var(--muted-foreground))]">
        <span>{b.busy}</span><span>{Math.round(b.progress * 100)}%</span>
      </div>
      <div className="h-1 mt-1 rounded bg-[hsl(var(--muted))] overflow-hidden">
        <div className="h-full bg-[hsl(var(--accent))] origin-left transition-transform" style={{ transform: `scaleX(${b.progress})` }} />
      </div>
    </div>
  );
}

function Meter({ peak, clipping }: { peak: number; clipping: boolean }) {
  const displayedPeak = Number.isFinite(peak) ? peak.toFixed(1) : '-inf';
  const scalePeak = Number.isFinite(peak) ? peak : -48;
  const pct = Math.max(0, Math.min(1, (scalePeak + 48) / 48));
  const ticks = [-48, -42, -36, -30, -24, -18, -12, -6, 0];
  return (
    <div
      className="w-[220px] max-w-full min-w-[190px] shrink-0"
      data-testid="meter-peak"
      role="meter"
      aria-label="Playback peak"
      aria-valuemin={-48}
      aria-valuemax={0}
      aria-valuenow={Math.max(-48, Math.min(0, scalePeak))}
      aria-valuetext={`${displayedPeak} dBFS`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="eyebrow !text-[9px] whitespace-nowrap">Playback peak</span>
        <div className="flex items-center gap-1.5">
          <span className="mono text-[10px] min-w-[68px] text-right tabular-nums">
            {displayedPeak} dBFS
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

      <div
        className="relative mt-2 h-[66px] overflow-hidden rounded-[5px] border"
        style={{
          background: 'linear-gradient(180deg, hsl(26 18% 13%), hsl(24 18% 9%))',
          borderColor: 'hsl(var(--border))',
          boxShadow: 'inset 0 2px 8px hsl(24 20% 3% / .6), inset 0 1px hsl(38 38% 84% / .035)',
        }}
        aria-hidden="true"
      >
        <div className="absolute inset-x-2 top-0 bottom-0">
          <div
            className="absolute inset-x-0 top-[18px] h-[2px] rounded-full"
            style={{
              background: 'linear-gradient(90deg, hsl(168 22% 45%) 0%, hsl(168 22% 45%) 54%, hsl(41 58% 52%) 76%, hsl(14 68% 54%) 100%)',
              opacity: 0.75,
            }}
          />
          {ticks.map((tick) => {
            const tickPosition = ((tick + 48) / 48) * 100;
            return (
              <div
                key={tick}
                className="absolute top-[11px] flex -translate-x-1/2 flex-col items-center"
                style={{ left: `${tickPosition}%` }}
              >
                <span
                  className="h-[12px] w-px"
                  style={{ background: tick >= -12 ? 'hsl(14 50% 50% / .72)' : 'hsl(32 14% 47% / .72)' }}
                />
                <span
                  className="mono mt-1 text-[7px] tabular-nums"
                  style={{ color: tick >= -12 ? 'hsl(14 50% 65%)' : 'hsl(32 14% 47%)' }}
                >
                  {tick}
                </span>
              </div>
            );
          })}
          <div
            className="absolute top-[3px] z-10 h-[24px] w-[2px] -translate-x-1/2 rounded-full transition-[left] duration-100 ease-out"
            style={{
              left: `${pct * 100}%`,
              background: 'hsl(41 58% 66%)',
              boxShadow: '0 0 5px hsl(41 58% 52% / .28)',
            }}
          >
            <span className="absolute -left-[2px] -top-[2px] h-[6px] w-[6px] rounded-full" style={{ background: 'hsl(41 58% 66%)' }} />
          </div>
          <span className="absolute bottom-[5px] right-0 mono text-[7px] uppercase tracking-[.16em]" style={{ color: 'hsl(32 14% 42%)' }}>
            dBFS · PEAK
          </span>
        </div>
      </div>
    </div>
  );
}

function Presets({ b }: { b: ReturnType<typeof useBackbin> }) {
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const imp = useRef<HTMLInputElement>(null);
  return (
    <div className="panel p-4">
      <p className="eyebrow mb-3">Presets</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
        {BUILTIN_PRESETS.map((p) => (
          <button key={p.id} onClick={() => b.applyPreset(p.id)} className={`text-left rounded-md px-3 py-2 border transition-colors ${b.selectedPreset === p.id ? 'border-[hsl(var(--primary))] bg-[hsl(var(--primary)/.1)]' : 'border-transparent hover:bg-[hsl(var(--muted))]'}`} data-testid={`button-preset-${p.id}`}>
            <div className="text-sm font-semibold">{p.name}</div>
            <div className="text-[11px] text-[hsl(var(--muted-foreground))] line-clamp-2">{p.description}</div>
          </button>
        ))}
      </div>
      <div className="mt-4 border-t border-[hsl(var(--border))] pt-3">
        <p className="eyebrow mb-2">Your crate</p>
        {b.customPresets.length === 0 && <p className="text-xs text-[hsl(var(--muted-foreground))] mb-2">No saved presets yet. Dial something in and file it below.</p>}
        <ul className="space-y-1">
          {b.customPresets.map((p) => (
            <li key={p.id} className={`flex items-center gap-1 rounded-md px-2 py-1 ${b.selectedPreset === p.id ? 'bg-[hsl(var(--primary)/.1)]' : ''}`}>
              {editing === p.id ? (
                <form className="flex flex-1 gap-1" onSubmit={(e) => { e.preventDefault(); if (editName.trim()) b.renamePreset(p.id, editName.trim()); setEditing(null); }}>
                  <input autoFocus className="field flex-1 !py-1" value={editName} onChange={(e) => setEditName(e.target.value)} data-testid={`input-rename-${p.id}`} />
                  <button className="btn !p-1.5" type="submit" data-testid={`button-rename-save-${p.id}`}><Check className="w-3.5 h-3.5" /></button>
                  <button className="btn !p-1.5" type="button" onClick={() => setEditing(null)}><X className="w-3.5 h-3.5" /></button>
                </form>
              ) : (
                <>
                  <button className="flex-1 text-left text-sm truncate hover:text-[hsl(var(--primary))]" onClick={() => b.applyPreset(p.id)} data-testid={`button-preset-${p.id}`}>{p.name}</button>
                  {confirmDel === p.id ? (
                    <>
                      <button className="btn !p-1.5 !text-[hsl(var(--destructive))]" onClick={() => { b.deletePreset(p.id); setConfirmDel(null); }} data-testid={`button-confirm-delete-${p.id}`}>Delete</button>
                      <button className="btn !p-1.5" onClick={() => setConfirmDel(null)}><X className="w-3.5 h-3.5" /></button>
                    </>
                  ) : (
                    <>
                      <button className="btn !p-1.5" title="Rename" onClick={() => { setEditing(p.id); setEditName(p.name); }} data-testid={`button-rename-${p.id}`}><Pencil className="w-3.5 h-3.5" /></button>
                      <button className="btn !p-1.5" title="Delete" onClick={() => setConfirmDel(p.id)} data-testid={`button-delete-${p.id}`}><Trash2 className="w-3.5 h-3.5" /></button>
                    </>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
        <form className="flex gap-2 mt-2" onSubmit={(e) => { e.preventDefault(); if (name.trim()) { b.savePreset(name.trim()); setName(''); } }}>
          <input className="field flex-1 min-w-0" placeholder="Name this sound" value={name} onChange={(e) => setName(e.target.value)} data-testid="input-preset-name" />
          <button className="btn" type="submit" disabled={!name.trim()} data-testid="button-save-preset"><Save className="w-3.5 h-3.5" /> Save</button>
        </form>
        <div className="flex gap-2 mt-2">
          <button className="btn flex-1 justify-center" onClick={() => imp.current?.click()} data-testid="button-import-presets"><FileUp className="w-3.5 h-3.5" /> Import JSON</button>
          <button className="btn flex-1 justify-center" onClick={() => b.exportPresets()} disabled={b.customPresets.length === 0} data-testid="button-export-presets"><FileDown className="w-3.5 h-3.5" /> Export JSON</button>
        </div>
        <input ref={imp} type="file" accept=".json,application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) b.importPresets(f); e.target.value = ''; }} />
      </div>
    </div>
  );
}

function Advanced({ b }: { b: ReturnType<typeof useBackbin> }) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const noise = useRef<HTMLInputElement>(null);
  const s = b.settings;
  return (
    <section className="mt-6">
      <div className="flex items-end justify-between mb-3">
        <div>
          <p className="eyebrow">Signal chain</p>
          <h3 className="text-xl font-bold">The back room</h3>
        </div>
      </div>
      <div className="panel p-4 grid sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-3">
        <div>
          <p className="text-xs mb-1 text-[hsl(var(--foreground)/.8)]">Era</p>
          <select className="field w-full" value={s.era} onChange={(e) => b.setEra(e.target.value)} data-testid="select-era">
            {ERAS.map((e: string) => <option key={e} value={e}>{e}</option>)}
          </select>
        </div>
        <div>
          <p className="text-xs mb-1 text-[hsl(var(--foreground)/.8)]" data-testid="label-normal-speed">Normal Speed</p>
          <div className="flex gap-1">
            {RPM_OPTIONS.map((option) => (
              <Toggle key={option.value} on={Math.abs(s.rpm-option.value)<0.5} onClick={() => b.setRpm(option.value)} testId={`button-rpm-${option.value<17?16:Math.round(option.value)}`}><span className="mono">{option.label}</span></Toggle>
            ))}
          </div>
        </div>
        <div>
          <p className="text-xs mb-1 text-[hsl(var(--foreground)/.8)]">Channels</p>
          <Toggle on={s.mono} onClick={() => b.setMono(!s.mono)} testId="button-mono">{s.mono ? 'Mono fold' : 'Stereo'}</Toggle>
        </div>
        <div>
          <p className="text-xs mb-1 text-[hsl(var(--foreground)/.8)]">Noise sample</p>
          <button className="btn w-full justify-center truncate" onClick={() => noise.current?.click()} data-testid="button-noise">
            <AudioLines className="w-3.5 h-3.5" /> <span className="truncate">{b.noiseName || 'Use built-in crackle'}</span>
          </button>
          <input ref={noise} type="file" accept={ACCEPT} hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) b.loadNoise(f); e.target.value = ''; }} />
        </div>
      </div>
      <div className="grid md:grid-cols-2 gap-3">
        {MODULES.map((m, index) => {
          const st = s.modules[m.id];
          const bypass = st?.bypass ?? false;
          const isOpen = open[m.id] ?? false;
          const peerId = MODULES[index % 2 === 0 ? index + 1 : index - 1]?.id;
          const toggleOpen = () => setOpen(current => {
            const nextOpen = !(current[m.id] ?? false);
            return { ...current, [m.id]: nextOpen, ...(peerId ? { [peerId]: nextOpen } : {}) };
          });
          return (
            <div key={m.id} className={`panel transition-opacity ${bypass ? 'opacity-60' : ''}`} data-testid={`module-${m.id}`}>
              <div className="flex items-center gap-3 p-3">
                <button className={`w-7 h-7 rounded-full grid place-items-center border transition-colors ${bypass ? 'border-[hsl(var(--border))] text-[hsl(var(--muted-foreground))]' : 'border-transparent bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]'}`} title={bypass ? 'Bypassed, click to enable' : 'Active, click to bypass'} onClick={() => b.toggleBypass(m.id)} data-testid={`button-bypass-${m.id}`}>
                  <Power className="w-3.5 h-3.5" />
                </button>
                <button className="flex flex-1 items-center gap-3 text-left min-w-0" onClick={toggleOpen} aria-expanded={isOpen} data-testid={`button-expand-${m.id}`}>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-semibold">{m.name}</div>
                    <div className={`text-[11px] text-[hsl(var(--muted-foreground))] ${m.id === 'ducking' ? 'whitespace-normal' : 'truncate'}`}>{m.description}</div>
                  </div>
                  <ChevronDown aria-hidden="true" className={`w-4 h-4 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                </button>
              </div>
              {isOpen && (
                <div className="px-3 pb-3 grid sm:grid-cols-2 gap-x-4 gap-y-2 rise" style={{ animationDuration: '.3s' }}>
                  {m.controls.map((c) => m.id === 'recordSpeed' && c.key === 'rpm' ? (
                    <div key={c.key} className="sm:col-span-2">
                      <p className="text-xs mb-1 text-[hsl(var(--foreground)/.8)]">Playback speed</p>
                      <div className="flex flex-wrap gap-1" role="group" aria-label="Record playback speed">
                        {RPM_OPTIONS.map(option => (
                          <Toggle key={option.value} on={Math.abs(st.params.rpm-option.value)<0.5} onClick={() => b.setParam(m.id,c.key,option.value)} disabled={bypass} testId={`button-record-speed-${Math.round(option.value)}`}><span className="mono">{option.label}</span></Toggle>
                        ))}
                      </div>
                      <p className="text-[11px] mt-1 text-[hsl(var(--muted-foreground))]">Playback and export change speed and pitch relative to Normal Speed.</p>
                    </div>
                  ) : m.id === 'intro' && c.key === 'spindown' ? (
                    <div key={c.key} className="sm:col-span-2">
                      <button
                        type="button"
                        className={`btn ${st.params.spindown ? 'on-chip' : ''}`}
                        disabled={bypass}
                        aria-pressed={!!st.params.spindown}
                        onClick={() => b.setParam(m.id, c.key, st.params.spindown ? 0 : 1)}
                        data-testid="button-spindown"
                      >Spindown: {st.params.spindown ? 'On' : 'Off'}</button>
                      <p className="text-[11px] mt-1 text-[hsl(var(--muted-foreground))]">Slows and fades the final two seconds. Hear it near the end of playback or in your export.</p>
                    </div>
                  ) : m.id === 'surface' && c.key === 'deepScratch' ? (
                    <div key={c.key}>
                      <button
                        type="button"
                        className={`btn ${st.params[c.key] ? 'on-chip' : ''}`}
                        disabled={bypass}
                        aria-pressed={!!st.params[c.key]}
                        onClick={() => b.setParam(m.id, c.key, st.params[c.key] ? 0 : 1)}
                        data-testid={`button-${c.key}`}
                      >{c.label}: {st.params[c.key] ? 'On' : 'Off'}</button>
                      <p className="text-[11px] mt-1 text-[hsl(var(--muted-foreground))]">
                         {`A persistent scratch every ${(60 / playbackRpm(s)).toFixed(2)} s at the selected RPM, for the full recording. No fading between turns. Independent of Scratch frequency and Clustering.`}
                      </p>
                    </div>
                  ) : (
                    <div key={c.key}>
                      <Knob label={c.label} min={c.min} max={c.max} step={c.step} unit={c.unit} value={st?.params[c.key] ?? c.min} disabled={bypass} onChange={(v) => b.setParam(m.id, c.key, v)} testId={`slider-${m.id}-${c.key}`} />
                      {m.id === 'ducking' && c.key === 'duck' && (
                        <p className="mt-2 text-[11px] text-[hsl(var(--muted-foreground))]">Noise ducking lowers added noise during louder passages to keep the mix clear. It is a creative option, rather than a feature of ordinary record playback.</p>
                      )}
                      {m.id === 'intro' && c.key === 'leadIn' && (
                        <p className="text-[11px] mt-1 text-[hsl(var(--muted-foreground))]">Audible before the track when you press Play; also included in export.</p>
                      )}
                      {m.id === 'intro' && c.key === 'leadOut' && (
                        <p className="text-[11px] mt-1 text-[hsl(var(--muted-foreground))]">The groove continues after the track in playback and export.</p>
                      )}
                      {m.id === 'surface' && c.key === 'scratch' && (
                        <div className="mt-2 text-[11px] text-[hsl(var(--muted-foreground))]" data-testid="scratch-frequency-guide">
                          <ul className="space-y-1">
                            <li>0: Off — Clean surface</li>
                            <li>1–2/min: Rare — Mint or lightly played copy</li>
                            <li>3–6/min: Occasional — Typical used LP</li>
                            <li>8–15/min: Frequent — Thrift-store copy</li>
                            <li>20–30/min: Heavy — Beat-up bin find</li>
                          </ul>
                          <p className="mt-2">Average randomized rate; event timing varies. Use Scratch level to adjust volume independently.</p>
                        </div>
                      )}
                      {m.id === 'surface' && c.key === 'scratchLevel' && (
                        <p className="mt-2 text-[11px] text-[hsl(var(--muted-foreground))]">Raise for louder random scratches; Scratch frequency must be above 0. 0% mutes them. Long Deep Scratch has its own level below. Age and optional Ducking also affect the level.</p>
                      )}
                      {m.id === 'surface' && c.key === 'color' && (
                        <div className="mt-1 flex justify-between text-[11px] text-[hsl(var(--muted-foreground))]" data-testid="dust-noise-color-labels">
                          <span>White</span>
                          <span>Pink</span>
                        </div>
                      )}
                      {m.id === 'surface' && c.key === 'deepScratchLevel' && (
                        <p className="mt-2 text-[11px] text-[hsl(var(--muted-foreground))]">Volume of the repeating Long Deep Scratch when enabled. 0% mutes it. Age and optional Ducking also affect the level.</p>
                      )}
                      {m.id === 'surface' && c.key === 'clustering' && (
                        <p className="mt-2 text-[11px] text-[hsl(var(--muted-foreground))]">0% keeps random scratches independently spaced. Raise it for short clumps and longer quiet gaps. Scratch frequency remains their long-term average; Long Deep Scratch is separate.</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

export default function Workshop() {
  const b = useBackbin();
  const [help, setHelp] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const bRef = useRef(b);
  bRef.current = b;

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA')) return;
      const x = bRef.current;
      if (!x.buffer) return;
      if (e.code === 'Space') { e.preventDefault(); x.togglePlay(); }
      else if (e.key === 'a' || e.key === 'A') x.setOriginal(!x.original);
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);

  const loaded = !!b.buffer;
  const s = b.settings;
  const busy = !!b.busy;

  return (
    <div className="min-h-[100dvh] max-w-6xl mx-auto px-4 md:px-8 pb-16">
      <Header playing={b.playing} />

      {b.error && (
        <div className="panel !border-[hsl(var(--destructive)/.6)] p-3 flex items-start gap-3 mb-4 rise" data-testid="status-error">
          <p className="flex-1 text-sm">{b.error}</p>
          <button className="btn !p-1.5" onClick={b.clearError} data-testid="button-dismiss-error"><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      {!loaded ? <Empty b={b} /> : (
        <main className="rise">
          <section className="panel p-4 md:p-5">
            <div className="flex flex-wrap items-center gap-4 mb-4">
              <Record spinning={b.playing} size={56} label={b.original ? 'NEW' : 'OLD'} />
              <div className="min-w-0 flex-1">
                <p className="eyebrow">Now on the platter</p>
                <p className="font-semibold truncate" data-testid="text-filename">{b.fileName}</p>
                <p className="mono text-[10px] text-[hsl(var(--muted-foreground))]">{fmt(b.duration)} · {b.buffer?.sampleRate.toLocaleString()} Hz decoded · {b.buffer?.numberOfChannels === 1 ? 'Mono' : 'Stereo'}</p>
              </div>
              <button className="btn" onClick={() => fileRef.current?.click()} disabled={busy} data-testid="button-replace"><Upload className="w-3.5 h-3.5" /> Replace</button>
              <input ref={fileRef} type="file" accept={ACCEPT} hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) b.loadFile(f); e.target.value = ''; }} />
            </div>
            <div className="space-y-3">
              <Waveform buffer={b.buffer} label="Original" active={b.original} position={b.position} duration={b.duration} onSeek={b.seek} color="hsl(38,38%,80%)" testId="canvas-original" />
              <Waveform buffer={b.processed} label="Backbin" active={!b.original} position={b.position} duration={b.duration} onSeek={b.seek} color="hsl(14,68%,54%)" testId="canvas-processed" pendingLabel={b.waveformStatus==='rendering'?'rendering…':'on demand'} />
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" className="btn" onClick={b.generateWaveform} disabled={busy||b.waveformStatus==='rendering'} data-testid="button-render-waveform">
                  <AudioLines className="w-3.5 h-3.5" />
                  {b.waveformStatus==='rendering'?'Rendering waveform…':b.processed?'Update Backbin waveform':'Render Backbin waveform'}
                </button>
                <p className="text-[11px] text-[hsl(var(--muted-foreground))]" data-testid="text-loading-mode">
                  {b.waveformStatus==='stale'?'Waveform reflects earlier settings. ':''}
                  On-demand visual waveform. Press Play to audition lead-in/out and spindown.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3 mt-4">
              <button type="button" className="btn !p-2" onClick={() => b.seek(0)} aria-label="Go to beginning" title="Go to beginning" data-testid="button-to-beginning">
                <SkipBack className="w-4 h-4" />
              </button>
              <button className="w-12 h-12 rounded-full grid place-items-center bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] transition-transform hover:scale-105 active:scale-95" onClick={b.togglePlay} aria-label={b.playing ? 'Pause' : 'Play'} data-testid="button-play">
                {b.playing ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5 ml-0.5" />}
              </button>
              <button type="button" className="btn !p-2" onClick={() => b.seek(b.duration > 3 ? b.duration - 3 : b.duration * 0.85)} aria-label="Go to ending" title="Go to ending" data-testid="button-to-ending">
                <SkipForward className="w-4 h-4" />
              </button>
              <span className="mono text-xs" data-testid="text-time">{fmt(b.position)} / {fmt(b.duration)}</span>
              <Toggle on={b.loop} onClick={() => b.setLoop(!b.loop)} testId="button-loop" title="Loop"><Repeat className="w-3.5 h-3.5" /> Loop</Toggle>
              <div className="flex rounded-md border border-[hsl(var(--border))] p-0.5" role="group">
                <button className={`px-3 py-1 text-xs font-semibold rounded transition-colors ${b.original ? 'bg-[hsl(var(--foreground))] text-[hsl(var(--background))]' : ''}`} onClick={() => b.setOriginal(true)} data-testid="button-original">Original</button>
                <button className={`px-3 py-1 text-xs font-semibold rounded transition-colors ${!b.original ? 'bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]' : ''}`} onClick={() => b.setOriginal(false)} data-testid="button-backbin">Backbin</button>
              </div>
              <Toggle on={b.loudnessMatch} onClick={() => b.setLoudnessMatch(!b.loudnessMatch)} testId="button-loudness" title="Automatically matches average playback level as effects change. No waveform update needed. Monitoring only; exports are unchanged.">Loudness match</Toggle>
              <div className="flex-1" />
              <Meter peak={b.peak} clipping={b.clipping} />
            </div>
            {busy && <Busy b={b} />}
          </section>

          <section className="grid lg:grid-cols-[1.3fr_1fr] gap-4 mt-4">
            <div className="panel p-5">
              <div className="flex items-end justify-between">
                <div>
                  <p className="eyebrow">Age</p>
                  <p className="text-xs text-[hsl(var(--muted-foreground))]">Approximate time in the bin, on a 0–50 year scale.</p>
                </div>
                <span className="mono text-4xl font-bold text-[hsl(var(--primary))]" data-testid="text-age">
                  {(s.age / 2).toFixed(1)}<span className="ml-2 text-sm font-normal">years</span>
                </span>
              </div>
              <input type="range" className="knob mt-4" min={0} max={100} step={1} value={s.age} style={{ ['--p' as string]: `${s.age}%` }} onChange={(e) => b.setAge(Number(e.target.value))} data-testid="slider-age" />
              <div className="flex justify-between mono text-[10px] text-[hsl(var(--muted-foreground))] mt-1"><span>shrinkwrapped</span><span>well loved</span><span>water damaged</span></div>

              <div className="mt-6 pt-4 border-t border-[hsl(var(--border))]">
                <div className="flex items-end justify-between gap-3">
                  <div>
                    <p className="eyebrow">Degradation intensity</p>
                    <p className="text-xs text-[hsl(var(--muted-foreground))]">More noise and wear.</p>
                  </div>
                  <span className="mono text-2xl font-bold text-[hsl(var(--primary))]" data-testid="text-intensity">{Math.round(s.intensity)}%</span>
                </div>
                <input type="range" className="knob mt-3" min={0} max={100} step={1} value={s.intensity} style={{ ['--p' as string]: `${s.intensity}%` }} onChange={(e) => b.setIntensity(Number(e.target.value))} aria-label="Degradation intensity" data-testid="slider-intensity" />
                <div className="flex justify-between mono text-[10px] text-[hsl(var(--muted-foreground))] mt-1"><span>Current sound</span><span>More degradation</span></div>
              </div>

              <div className="mt-6 pt-4 border-t border-[hsl(var(--border))]">
                <p className="eyebrow mb-2">Seed</p>
                <div className="flex flex-wrap gap-2 items-center">
                  <input type="number" className="field mono w-32" value={s.seed} onChange={(e) => b.setSeed(Number(e.target.value) || 0)} data-testid="input-seed" />
                  <button className="btn" onClick={b.reroll} disabled={s.lockSeed} data-testid="button-reroll"><Dices className="w-3.5 h-3.5" /> Reroll</button>
                  <Toggle on={s.lockSeed} onClick={() => b.setLockSeed(!s.lockSeed)} testId="button-lock-seed" title="Keep the seed across presets and exports">
                    {s.lockSeed ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />} {s.lockSeed ? 'Locked' : 'Lock'}
                  </Toggle>
                </div>
                <p className="text-[11px] mt-2 text-[hsl(var(--muted-foreground))]">Same seed, same scratches. Reroll finds a different copy of the same record.</p>
              </div>

              <div className="mt-6 pt-4 border-t border-[hsl(var(--border))]">
                <p className="eyebrow mb-2">Export</p>
                <div className="flex flex-wrap gap-2">
                  <button className="btn btn-p" onClick={() => b.exportAudio('wav')} disabled={busy || !b.buffer} data-testid="button-export-wav"><Download className="w-3.5 h-3.5" /> WAV 24-bit</button>
                  <button className="btn" onClick={() => b.exportAudio('mp3')} disabled={busy || !b.buffer} data-testid="button-export-mp3"><Download className="w-3.5 h-3.5" /> MP3</button>
                </div>
                <p className="text-[11px] mt-2 text-[hsl(var(--muted-foreground))]">WAV keeps every crackle intact for your DAW. MP3 is for sending to a friend. Both render on this device.</p>
              </div>
            </div>
            <Presets b={b} />
          </section>

          <Advanced b={b} />
        </main>
      )}

      <footer className="mt-12 grid md:grid-cols-2 gap-4">
        {!loaded && <section className="panel p-4 md:col-span-2" aria-labelledby="suggested-uses-title" data-testid="section-suggested-uses">
          <h2 id="suggested-uses-title" className="eyebrow mb-2">Suggested uses</h2>
          <div className="space-y-4 text-sm text-[hsl(var(--muted-foreground))]">
            <p className="font-bold text-[hsl(var(--primary))]">Backbin turns your own audio into material that sounds like it came out of a used-record bin. Here are some ways to use it.</p>
            <div>
              <h3 className="font-bold text-[hsl(var(--foreground))]">Sample your own material.</h3>
              <p>Sampling old records is a big part of making music, but clearing other people's samples is slow and costly. Run your own demos, stems, and recordings through Backbin, then chop and loop them as if you'd dug them out of a back bin.</p>
            </div>
            <div>
              <h3 className="font-bold text-[hsl(var(--foreground))]">Play records slower or faster.</h3>
              <p>Flip the speed switch on the record player to create some nice slow or fast playback effects. Try a 45 single at 33 1/3 rpm, for example.</p>
            </div>
            <div>
              <h3 className="font-bold text-[hsl(var(--foreground))]">Make textures from field recordings.</h3>
              <p>Age your rain, street, or night recordings into loops that feel like a found record. Reverse, stretch, or granulate the result for something stranger.</p>
            </div>
            <div>
              <h3 className="font-bold text-[hsl(var(--foreground))]">Resample your own work.</h3>
              <p>Give old demos and unfinished tracks a second life. Process them, cut them up, and build new pieces from the pieces.</p>
            </div>
            <div>
              <h3 className="font-bold text-[hsl(var(--foreground))]">Release a "found record" version.</h3>
              <p>Make an aged edition of a piano or ambient piece as a stylistic release or a companion to the original.</p>
            </div>
            <div>
              <h3 className="font-bold text-[hsl(var(--foreground))]">Build beats and loops.</h3>
              <p>Use aged audio as the raw material for beats, breaks, and sample-based tracks.</p>
            </div>
            <div>
              <h3 className="font-bold text-[hsl(var(--foreground))]">Add period sound to film, video, and games.</h3>
              <p>Make diegetic music for a radio, phonograph, or jukebox scene, with an era that matches your setting.</p>
            </div>
            <div>
              <h3 className="font-bold text-[hsl(var(--foreground))]">Learn how eras sound.</h3>
              <p>Switch between the 1930s shellac, 1950s, and 1970s presets to hear how format and wear shape a recording.</p>
            </div>
            <div>
              <h3 className="font-bold text-[hsl(var(--foreground))]">A note on source material.</h3>
              <p>Good sources include your own recordings and field recordings, tracks you've composed or performed, public-domain or CC0 audio, and music you've licensed for this use. If you use AI-generated music, check the generator's terms for commercial use. Purely AI-generated audio may not be protected by copyright, so don't assume you own it.</p>
            </div>
            <p>Backbin processes audio on your device and doesn't grant any rights to it. It doesn't change who owns a recording, so only upload audio you have permission to use.</p>
          </div>
        </section>}
        <div className="panel p-4">
          <p className="eyebrow mb-2 flex items-center gap-2"><ShieldCheck className="w-3.5 h-3.5" /> Private by design</p>
          <p className="text-sm text-[hsl(var(--muted-foreground))]">No uploads, no accounts, no audio servers. Audio is decoded, processed and exported in your browser. Presets stay in this browser's storage. The published app is cached for offline use after its first full load.</p>
        </div>
        <div className="panel p-4">
          <button className="eyebrow flex items-center gap-2 w-full" onClick={() => setHelp(!help)} data-testid="button-help">
            <Keyboard className="w-3.5 h-3.5" /> Keys and tips <ChevronDown className={`w-3.5 h-3.5 ml-auto transition-transform ${help ? 'rotate-180' : ''}`} />
          </button>
          <ul className="mt-3 space-y-1.5 text-sm text-[hsl(var(--muted-foreground))]">
            <li><kbd className="mono text-[11px] px-1.5 py-0.5 rounded border border-[hsl(var(--border))] text-[hsl(var(--foreground))]">Space</kbd> play / pause</li>
            <li><kbd className="mono text-[11px] px-1.5 py-0.5 rounded border border-[hsl(var(--border))] text-[hsl(var(--foreground))]">A</kbd> compare original and Backbin</li>
            {help && (
              <>
                <li>Click either waveform to seek.</li>
                <li>Turn on loudness match before judging; louder always sounds better.</li>
                <li>Watch the CLIP light. If it trips, ease off saturation or output.</li>
                <li>Files up to 15 minutes. FLAC, AIFF and OGG depend on browser support.</li>
              </>
            )}
          </ul>
        </div>
      </footer>
    </div>
  );
}
