import { useState, type CSSProperties } from 'react';
import type { AppState, Session } from '../types';
import { catById, taskColor } from '../types';
import { energyFor, sessionsOn, type Interval } from '../lib/scheduler';
import { timesLabel } from '../lib/suggestions';
import type { Tip } from '../lib/tips';
import { fmtDuration, fmtLong, minToHm, nowMinutes } from '../lib/time';
import { CatIcon, CatMark, EnergyIcon, Icon } from './Icons';
import { type Block } from './DayAgenda';
import { PALETTES, type PaletteId } from '../lib/palettes';
import { DayTimeline } from './DayTimeline';
import { comboLinks, type CoachCombo } from '../lib/coach';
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


/** Lo que toca ahora (o lo siguiente), con un botón grande para marcarlo */
function NowCard({ state, today, onComplete, onPostpone, onTap }: { state: AppState; today: string; onComplete: (s: Session) => void; onPostpone: (s: Session) => void; onTap: (s: Session) => void }) {
  const now = nowMinutes();
  const tasks = new Map(state.tasks.map((t) => [t.id, t]));
  const day = sessionsOn(state.sessions, today).sort((x, y) => x.start - y.start);
  const done = day.filter((s) => s.status === 'done').length;
  const pending = day.filter((s) => s.status === 'planned' && s.start + s.duration > now);
  const cur = pending[0];
  const isNow = cur && cur.start <= now;
  const t = cur ? tasks.get(cur.taskId) : undefined;
  const pct = day.length ? done / day.length : 0;
  return (
    <section className="hero now-hero" data-tour="hero">
      <HeroScene />
      <div className="now-top">
        <span>
          {day.length ? (
            <>
              <strong>{done}</strong> de {day.length} hechas hoy
            </>
          ) : (
            'Hoy tienes el día libre'
          )}
        </span>
        <span className="now-bar">
          <span style={{ width: `${Math.round(pct * 100)}%` }} />
        </span>
      </div>
      {cur && t ? (
        <div className="now-task">
          <p className="now-kicker">{isNow ? 'Ahora toca' : `A las ${minToHm(cur.start)}`}</p>
          <button className="now-main" onClick={() => onTap(cur)}>
            <CatIcon cat={t.category} title={t.title} color="#fff" size={52} />
            <span className="grow">
              <strong>{t.title}</strong>
              <small>
                {minToHm(cur.start)}–{minToHm(cur.start + cur.duration)} · {fmtDuration(cur.duration)}
              </small>
            </span>
          </button>
          <div className="now-actions">
            <button className="now-done" onClick={() => onComplete(cur)}>
              <Icon name="check" size={22} /> Hecho
            </button>
            <button className="now-later" onClick={() => onPostpone(cur)}>
              Más tarde
            </button>
          </div>
        </div>
      ) : (
        <div className="now-task empty">
          <p className="now-kicker">{day.length && done === day.length ? '¡Todo hecho por hoy!' : 'Nada pendiente'}</p>
          <p className="now-free">Disfruta de tu tiempo libre. Si se te ocurre algo, pulsa «Añadir».</p>
        </div>
      )}
    </section>
  );
}

export function TodayView(props: Props) {
  const { state, today } = props;
  const p = state.profile!;
  const energy = energyFor(state, today);
  const declared = state.energy[today] != null;

  return (
    <div className="view today-simple">
      <header className="today-head">
        <div className="today-row">
          <div>
            <p className="eyebrow cap">{fmtLong(today)}</p>
            <h1>
              {greeting()}
              {p.name ? `, ${p.name}` : ''}
            </h1>
          </div>
          <div className="head-actions">
            <button className={`energy-pill ${declared ? '' : 'pulse'}`} onClick={props.onEnergy} aria-label="Cambiar energía de hoy">
              <EnergyIcon value={energy} /> {energy}%
            </button>
            <button className="gear-btn" onClick={props.onSettings} aria-label="Ajustes">
              <Icon name="gear" size={20} />
            </button>
          </div>
        </div>
        <div className="swatch-dots" role="radiogroup" aria-label="Color de la app">
          {PALETTES.map((pl) => (
            <button
              key={pl.id}
              role="radio"
              aria-checked={(state.palette ?? 'calma') === pl.id}
              aria-label={`Color ${pl.name}`}
              className={`swatch-dot ${(state.palette ?? 'calma') === pl.id ? 'on' : ''}`}
              style={{ background: `linear-gradient(135deg, ${pl.swatch[1]} 0 50%, ${pl.id === 'lima' ? pl.swatch[3] : pl.swatch[2]} 50% 100%)` }}
              onClick={() => props.onPalette(pl.id)}
            />
          ))}
        </div>
      </header>

      <NowCard state={state} today={today} onComplete={props.onComplete} onPostpone={props.onPostpone} onTap={props.onTap} />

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

      <h2 className="section-title">Tu día</h2>
      <div className="card agenda-card" data-tour="dia">
        <DayTimeline
          simple
          state={state}
          date={today}
          now={nowMinutes()}
          links={comboLinks(state, today, currentCtx())}
          onTap={props.onTap}
          onToggle={(s) => (s.status === 'done' ? props.onUndo(s) : props.onComplete(s))}
          onTapGap={props.onTapGap}
          onTapBlock={props.onTapBlock}
        />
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

