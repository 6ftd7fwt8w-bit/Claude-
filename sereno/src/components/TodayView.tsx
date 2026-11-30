import { useState, type CSSProperties, type ReactNode } from 'react';
import type { AppState, Session } from '../types';
import { catById, taskColor } from '../types';
import { energyFor, sessionsOn, type Interval } from '../lib/scheduler';
import { phraseOfDay } from '../lib/phrases';
import { timesLabel } from '../lib/suggestions';
import type { Tip } from '../lib/tips';
import { addDays, fmtDuration, fmtLong, fmtRelative, minToHm, nowMinutes } from '../lib/time';
import { CatMark, EnergyIcon, Icon } from './Icons';
import { DayAgenda, freeGaps, type Block } from './DayAgenda';
import { mindIndex } from '../lib/mind';
import { PALETTES, type PaletteId } from '../lib/palettes';
import { AskBar } from './AskBar';
import { CoachCard } from './CoachCard';
import { DayTimeline } from './DayTimeline';
import { coachCombos, comboLinks, type CoachCombo } from '../lib/coach';
import { currentCtx } from '../store';

interface Props {
  state: AppState;
  today: string;
  onComplete: (s: Session) => void;
  onUndo: (s: Session) => void;
  onPostpone: (s: Session) => void;
  onMove: (s: Session) => void;
  onJournal: (text: string) => void;
  onEnergy: () => void;
  onPull: () => void;
  onTipAction: (t: Tip) => void;
  onBreathe: () => void;
  onRecharge: (sessionId: string) => void;
  onOpenMind: () => void;
  onTap: (s: Session) => void;
  onTapTime: (minute: number) => void;
  onTapGap: (gap: Interval) => void;
  onDrop: (s: Session, start: number) => void;
  onTapBlock: (b: Block, minute: number) => void;
  onSettings: () => void;
  onPalette: (id: PaletteId) => void;
  onCapture: (text?: string) => void;
  onHintSeen: () => void;
  onQuiz: () => void;
  onApplyCombo: (c: CoachCombo) => void;
  onApplyAll: (cs: CoachCombo[]) => void;
}

function greeting(): string {
  const h = new Date().getHours();
  if (h < 6) return 'Buenas noches';
  if (h < 13) return 'Buenos días';
  if (h < 21) return 'Buenas tardes';
  return 'Buenas noches';
}

export function sessionLabel(state: AppState, s: Session): string {
  const task = state.tasks.find((t) => t.id === s.taskId);
  if (!task) return '';
  if (task.kind === 'flexible') {
    const all = state.sessions
      .filter((x) => x.taskId === task.id)
      .sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
    if (all.length === 1) return 'Una vez';
    return `Sesión ${all.findIndex((x) => x.id === s.id) + 1} de ${all.length}`;
  }
  if (task.kind === 'habito') return `${task.routine ? 'Cotidiana' : 'Hábito'} · ${timesLabel(task.timesPerWeek ?? 1, task.days, task.timesPerMonth)}`;
  return 'Con hora fija';
}

export function SessionCard({
  state,
  s,
  onComplete,
  onUndo,
  onPostpone,
  onMove,
  onPrepare,
  compact,
}: {
  state: AppState;
  s: Session;
  onComplete?: (s: Session) => void;
  onUndo?: (s: Session) => void;
  onPostpone?: (s: Session) => void;
  onMove?: (s: Session) => void;
  onPrepare?: () => void;
  compact?: boolean;
}) {
  const task = state.tasks.find((t) => t.id === s.taskId);
  const cat = catById(task?.category ?? 'bienestar');
  const done = s.status === 'done';
  return (
    <div className={`session ${done ? 'done' : ''}`} style={{ '--cat': taskColor(task) } as CSSProperties}>
      <div className="session-time">
        <strong>{minToHm(s.start)}</strong>
        <span>{fmtDuration(s.duration)}</span>
      </div>
      <div className="session-body">
        <div className="session-title">
          {task?.title ?? '—'}
          {s.pinned && <span title="Colocada a mano"> •</span>}
          {task?.source && <span title="De tu calendario"> ▦</span>}
        </div>
        <div className="session-meta">
          <CatMark cat={cat.id} color={taskColor(task)} title={task?.title} /> {cat.label}
          {!compact && <span className="muted"> · {sessionLabel(state, s)}</span>}
        </div>
        {!done && (onPostpone || onMove) && (
          <div className="session-actions">
            {onPostpone && (
              <button className="link" onClick={() => onPostpone(s)}>
                {task?.kind === 'evento' ? 'Quitar' : 'Hoy no puedo'}
              </button>
            )}
            {onMove && (
              <button className="link muted-link" onClick={() => onMove(s)}>
                Mover
              </button>
            )}
            {onPrepare && (task?.category === 'proyectos' || task?.category === 'trabajo') && (
              <button className="link prepare-link" onClick={onPrepare}>
                ○ Prepárate
              </button>
            )}
          </div>
        )}
      </div>
      {onComplete && (
        <button
          className={`check ${done ? 'on' : ''}`}
          aria-label={done ? 'Marcar como pendiente' : 'Marcar como hecho'}
          onClick={() => (done ? onUndo?.(s) : onComplete(s))}
        >
          {done ? '✓' : ''}
        </button>
      )}
    </div>
  );
}

/** Anillo grande de la cabecera: progreso de hoy alrededor y el tiempo libre en el centro */
function HeroRing({ value, children }: { value: number; children: ReactNode }) {
  const size = 156;
  const r = 66;
  const c = 2 * Math.PI * r;
  return (
    <div className="hero-ring">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--hero-track)" strokeWidth="11" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--hero-ring)"
          strokeWidth="11"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - Math.min(1, Math.max(0.001, value)))}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          style={{ transition: 'stroke-dashoffset .9s ease', opacity: value > 0 ? 1 : 0 }}
        />
      </svg>
      <div className="hero-ring-in">{children}</div>
    </div>
  );
}

/** Combinaciones de hoy; si hoy no hay nada que combinar, las del próximo día que sí tenga */
function coachFor(state: AppState, today: string): { combos: CoachCombo[]; dayLabel?: string } {
  const ctx = currentCtx();
  for (let i = 0; i < 7; i++) {
    const d = addDays(today, i);
    const combos = coachCombos(state, d, ctx);
    if (combos.some((c) => c.partner) || (i === 0 && combos.length)) return { combos, dayLabel: i === 0 ? undefined : fmtRelative(d, today) };
  }
  return { combos: [] };
}

/** Paisaje de la cabecera: montañas, y el sol o la luna según la hora del día */
function HeroScene() {
  const now = new Date();
  const h = now.getHours() + now.getMinutes() / 60;
  const night = h < 7 || h >= 20.5;
  // el sol recorre un arco de 7:00 a 20:30
  const t = night ? 0.78 : Math.min(1, Math.max(0, (h - 7) / 13.5));
  const x = 8 + t * 84;
  const y = 40 - Math.sin(t * Math.PI) * 30;
  return (
    <>
      <span className={night ? 'hero-moon' : 'hero-sun'} style={{ left: `${x}%`, top: `${night ? 22 : 30 + (y / 40) * 38}%` }} aria-hidden="true" />
    <svg className="hero-scene" viewBox="0 0 100 60" preserveAspectRatio="none" aria-hidden="true">
      {night &&
        [
          [12, 10],
          [24, 18],
          [38, 8],
          [55, 15],
          [70, 6],
          [86, 13],
          [93, 24],
          [6, 26],
        ].map(([sx, sy], k) => <circle key={k} className="star" cx={sx} cy={sy} r={0.55} style={{ animationDelay: `${k * 0.4}s` }} />)}
      <path className="hill back" d="M0 44 C 12 34, 22 36, 32 40 S 52 30, 64 36 S 86 32, 100 38 V60 H0 Z" />
      <path className="hill front" d="M0 50 C 14 44, 26 47, 40 49 S 66 42, 78 46 S 94 48, 100 45 V60 H0 Z" />
    </svg>
    </>
  );
}

/** Cabecera de color: lo hecho, lo libre que te queda (lo mismo que ves en la agenda) y tu mente. */
function TodaySummary({
  state,
  today,
  done,
  total,
  onOpenMind,
}: {
  state: AppState;
  today: string;
  done: number;
  total: number;
  onOpenMind: () => void;
}) {
  const [help, setHelp] = useState(false);
  const left = freeGaps(state, today, Math.ceil(nowMinutes() / 15) * 15).reduce((a, g) => a + g.end - g.start, 0);
  const m = mindIndex(state, today);
  const pct = total ? done / total : 0;
  return (
    <section className="hero" data-tour="hero">
      <HeroScene />
      <div className="hero-row">
        <div className="hero-stat">
          <strong>
            {done}
            <small>/{total}</small>
          </strong>
          <span>hechas</span>
        </div>
        <HeroRing value={pct}>
          <strong>{left ? fmtDuration(left) : '0 min'}</strong>
          <span>libres hoy</span>
        </HeroRing>
        <button className="hero-stat" onClick={onOpenMind} aria-label="Ver tu mente hoy">
          <strong>{m.score}</strong>
          <span>mente ›</span>
        </button>
      </div>
      <div className="hero-bar" aria-label={`Progreso de hoy ${Math.round(pct * 100)}%`}>
        <span style={{ width: `${Math.round(pct * 100)}%` }} />
      </div>
      <button className="hero-help" onClick={() => setHelp((h) => !h)} aria-expanded={help}>
        {total === 0 ? 'Día libre' : `${Math.round(pct * 100)} % hecho`} · ⓘ
      </button>
      {help && (
        <p className="hero-help-text">
          Es la suma de los huecos marcados como <strong>«Libre»</strong> en tu agenda (de 30 min o más), desde ahora hasta
          que empieza tu desconexión. Toca cualquier hueco libre para llenarlo con algo.
        </p>
      )}
    </section>
  );
}

export function TodayView(props: Props) {
  const { state, today } = props;
  const p = state.profile!;
  const tasks = new Map(state.tasks.map((t) => [t.id, t]));
  const sessions = sessionsOn(state.sessions, today);
  const routines = sessions.filter((s) => tasks.get(s.taskId)?.routine);
  const main = sessions.filter((s) => !tasks.get(s.taskId)?.routine);
  const done = sessions.filter((s) => s.status === 'done').length;
  const energy = energyFor(state, today);
  const declared = state.energy[today] != null;
  const [view, setViewState] = useState<'linea' | 'horas'>(() => {
    try {
      return localStorage.getItem('sereno:vista') === 'horas' ? 'horas' : 'linea';
    } catch {
      return 'linea';
    }
  });
  const setView = (v: 'linea' | 'horas') => {
    setViewState(v);
    try {
      localStorage.setItem('sereno:vista', v);
    } catch {
      /* sin almacenamiento */
    }
  };


  return (
    <div className="view">
      <header className="today-head">
        <div className="today-top">
          <p className="eyebrow cap">{fmtLong(today)}</p>
          <div className="swatch-dots" role="radiogroup" aria-label="Estilo de color">
            {PALETTES.map((pl) => (
              <button
                key={pl.id}
                role="radio"
                aria-checked={(state.palette ?? 'calma') === pl.id}
                aria-label={`Estilo ${pl.name}`}
                title={pl.name}
                className={`swatch-dot ${(state.palette ?? 'calma') === pl.id ? 'on' : ''}`}
                style={{ background: `linear-gradient(135deg, ${pl.swatch[1]} 0 50%, ${pl.id === 'lima' ? pl.swatch[3] : pl.swatch[2]} 50% 100%)` }}
                onClick={() => props.onPalette(pl.id)}
              />
            ))}
          </div>
        </div>
        <div className="today-row">
          <h1>
            {greeting()}
            {p.name ? `, ${p.name}` : ''}
          </h1>
          <div className="head-actions">
            <button className={`energy-pill ${declared ? '' : 'pulse'}`} onClick={props.onEnergy} aria-label="Cambiar energía de hoy">
              <EnergyIcon value={energy} /> {energy}%
            </button>
            <button className="gear-btn" onClick={props.onSettings} aria-label="Tu rutina y ajustes">
              <Icon name="gear" size={20} />
            </button>
          </div>
        </div>
        <p className="today-phrase">{phraseOfDay(today)}</p>
      </header>

      <div data-tour="anadir">
        <AskBar onSubmit={(t) => props.onCapture(t)} onOpen={() => props.onCapture()} />
      </div>

      <TodaySummary state={state} today={today} done={done} total={sessions.length} onOpenMind={props.onOpenMind} />

      {!state.persona && (
        <button className="quiz-invite" onClick={props.onQuiz}>
          <span className="qi-icon">
            <Icon name="spark" size={24} />
          </span>
          <span className="grow">
            <strong>Descubre tu perfil</strong>
            <small>6 preguntas · ajusto tu plan a ti</small>
          </span>
          <span className="qi-go">›</span>
        </button>
      )}

      <CoachCard state={state} {...coachFor(state, today)} onApply={props.onApplyCombo} onApplyAll={props.onApplyAll} />

      <div className="agenda-head">
        <h2 className="section-title">Tu día</h2>
        <div className="segmented two mini-seg" role="tablist" aria-label="Vista del día">
          <button className={view === 'linea' ? 'on' : ''} onClick={() => setView('linea')}>
            Línea
          </button>
          <button className={view === 'horas' ? 'on' : ''} onClick={() => setView('horas')}>
            Horas
          </button>
        </div>
      </div>
      {main.length === 0 && routines.length === 0 && (
        <p className="empty small-empty">Hoy no tienes nada planificado. Escribe arriba lo que tengas en mente y lo coloco.</p>
      )}
      <div className="card agenda-card" data-tour="dia">
        {view === 'linea' ? (
          <DayTimeline
            state={state}
            date={today}
            now={nowMinutes()}
            links={comboLinks(state, today, currentCtx())}
            onTap={props.onTap}
            onToggle={(s) => (s.status === 'done' ? props.onUndo(s) : props.onComplete(s))}
            onTapGap={props.onTapGap}
            onTapBlock={props.onTapBlock}
          />
        ) : (
          <DayAgenda
            state={state}
            date={today}
            now={nowMinutes()}
            onTap={props.onTap}
            onToggle={(s) => (s.status === 'done' ? props.onUndo(s) : props.onComplete(s))}
            onTapTime={props.onTapTime}
            onTapGap={props.onTapGap}
            onDrop={props.onDrop}
            onTapBlock={props.onTapBlock}
          />
        )}
      </div>

      <div className="quick-row">
        <button className="btn soft" onClick={props.onPull}>
          <Icon name="clock" /> Tengo un hueco, ¿qué adelanto?
        </button>
        <button className="btn soft" onClick={props.onBreathe}>
          <Icon name="wind" /> Respirar
        </button>
      </div>

      {(new Date().getHours() >= 17 || state.journal[today]) && (
        <JournalCard key={today} initial={state.journal[today] ?? ''} onSave={props.onJournal} />
      )}
    </div>
  );
}

function JournalCard({ initial, onSave }: { initial: string; onSave: (t: string) => void }) {
  const [text, setText] = useState(initial);
  const [editing, setEditing] = useState(!initial);
  return (
    <section className="card journal">
      <p className="h3 journal-title"><Icon name="moon" /> Antes de dormir</p>
      {editing ? (
        <>
          <p className="muted small">¿Qué te ha hecho bien hoy? Una cosa pequeña basta.</p>
          <textarea value={text} rows={2} placeholder="Hoy agradezco…" onChange={(e) => setText(e.target.value)} />
          <button
            className="btn primary"
            disabled={!text.trim()}
            onClick={() => {
              onSave(text);
              setEditing(false);
            }}
          >
            Guardar en mi diario
          </button>
        </>
      ) : (
        <p className="journal-text" onClick={() => setEditing(true)}>
          “{text}”
        </p>
      )}
    </section>
  );
}

