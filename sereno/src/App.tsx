import { useCallback, useEffect, useRef, useState } from 'react';
import { currentCtx, hydrate, useStore, type Action } from './store';
import type { AppState, Session, Task } from './types';
import {
  addRechargeBefore,
  addTask,
  setSessionDuration,
  setSessionNote,
  setDayOverride,
  setAreaTargets,
  scheduleOne,
  autoMove,
  fixConflict,
  type Interval,
  archiveTask,
  breaksFor,
  isWorkDay,
  setDayBreaks,
  completeSession,
  editTask,
  importEvents,
  moveSession,
  pullForward,
  replanAll,
  rollover,
  setEnergy,
  uncompleteSession,
  type NewTaskInput,
} from './lib/scheduler';
import { randomDonePhrase } from './lib/phrases';
import { buy, claimAchievements } from './lib/rewards';
import { applyValues, pruneValueBlocks } from './lib/values';
import { icsToEvents } from './lib/ics';
import { guessCategory, learnCategory } from './lib/parse';
import type { Tip } from './lib/tips';
import { nowMinutes, todayKey } from './lib/time';
import {
  isNative,
  onOpenUrl,
  onResume,
  readIphoneCalendar,
  scheduleNotifications,
  syncWidget,
  takeWidgetActions,
  tapFeedback,
} from './native';
import { recurringToTask } from './components/Onboarding';
import { ProfileQuiz } from './components/ProfileQuiz';
import { SimpleAdd, type Role } from './components/SimpleAdd';
type AddPresetKind = { kind: 'una' | 'repite' | 'proyecto'; role?: Role };
import type { YouSub } from './components/YouView';
import { ProjectsView } from './components/ProjectsView';
import { Harmony } from './components/Harmony';
import { Welcome } from './components/Welcome';
import type { QuizPlan } from './lib/quiz';
import { Tour } from './components/Tour';
import { applyPalette, type PaletteId } from './lib/palettes';
import { applyCombo, autoCoach } from './lib/coach';
import { ProjectSheet } from './components/ProjectSheet';
import { MindSheet } from './components/MindCard';
import { SessionSheet } from './components/SessionSheet';
import { AddAtSheet, FillGapSheet } from './components/AgendaSheets';
import { BlockSheet } from './components/BlockSheet';
import { ValuesView } from './components/ValuesView';
import { Icon, TabIcon } from './components/Icons';
import type { Block } from './components/DayAgenda';
import { EnergyCheck } from './components/EnergyCheck';
import { TodayView } from './components/TodayView';
import { CalendarView } from './components/CalendarView';
import { GoalsView } from './components/GoalsView';
import { BonsaiView } from './components/BonsaiView';
import { SettingsView } from './components/SettingsView';
import { AddTask, type AddPreset } from './components/AddTask';
import { MoveSheet } from './components/MoveSheet';
import { Breathe, Celebration, Confirm, Toast } from './components/ui';
import { logProgress, postponeWithProgress } from './lib/kinds';
import { TimeSpentSheet, type SpentMode } from './components/TimeSpent';

type Tab = 'hoy' | 'calendario' | 'proyectos' | 'armonia' | 'bonsai' | 'ajustes';
type Modal = null | 'add' | 'capture' | 'energy' | 'breathe' | 'settings' | 'mind';

const TABS: { id: Tab; label: string }[] = [
  { id: 'hoy', label: 'Hoy' },
  { id: 'calendario', label: 'Calendario' },
  { id: 'proyectos', label: 'Proyectos' },
  { id: 'armonia', label: 'Armonía' },
  { id: 'bonsai', label: 'Bonsái' },
  { id: 'ajustes', label: 'Ajustes' },
];

export default function App() {
  const { state, act: rawAct, reset, replace } = useStore();
  const [today, setToday] = useState(todayKey());
  const [tab, setTab] = useState<Tab>('hoy');
  const [modal, setModal] = useState<Modal>(null);
  const [preset, setPreset] = useState<AddPreset | undefined>();
  const [editing, setEditing] = useState<Task | undefined>();
  const [moving, setMoving] = useState<Session | undefined>();
  const [openedId, setOpenedId] = useState<string | undefined>();
  const [acting, setActing] = useState<Session | undefined>();
  const [addAt, setAddAt] = useState<{ date: string; start: number; max?: number } | null>(null);
  const [gapAt, setGapAt] = useState<{ date: string; gap: Interval } | null>(null);
  const [blockAt, setBlockAt] = useState<{ date: string; block: Block; minute: number } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [capture, setCapture] = useState<{ text?: string; date?: string; preset?: AddPresetKind }>({});
  const [quiz, setQuiz] = useState(false);
  const [spent, setSpent] = useState<{ s: Session; mode: SpentMode } | null>(null);
  const [sub, setSub] = useState<YouSub | null>(null);
  const [celebration, setCelebration] = useState<{ text: string; sub?: string } | null>(null);
  const [question, setQuestion] = useState<{ text: string; yes: string; onYes: () => void } | null>(null);
  const ask = (text: string, yes: string, onYes: () => void) => setQuestion({ text, yes, onYes });
  const stateRef = useRef(state);
  stateRef.current = state;

  const say = (m?: string) => m && setToast(m);

  useEffect(() => applyPalette(state.palette, state.theme), [state.palette, state.theme]);
  // el coach combina solo tus tareas de los próximos días (una vez por combinación)
  useEffect(() => {
    if (!state.profile || state.profile.autoCoach === false) return;
    const preview = autoCoach(state, currentCtx());
    if (!preview.applied.length) return;
    let applied = preview.applied;
    rawAct((s, ctx) => {
      const r = autoCoach(s, ctx);
      applied = r.applied;
      return r.state;
    });
    const first = applied[0];
    const msg =
      applied.length === 1 && first.focus && first.partner
        ? `Tu coach ha combinado «${first.partner.title}» ${first.partner.when === 'antes' ? 'justo antes de' : 'después de'} «${first.focus.task.title}».`
        : `Tu coach ha hecho ${applied.length} combinaciones esta semana para que llegues a tu foco con la mente a punto.`;
    const t = setTimeout(() => setToast(msg), 1200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.sessions, state.tasks, state.profile?.autoCoach]);
  const setPalette = (palette: PaletteId) => rawAct((s) => ({ ...s, palette }));

  /** Cada acción comprueba además si se ha desbloqueado algún logro. */
  const act = useCallback(
    (fn: Action): string | undefined => {
      const msg = rawAct(fn);
      let fresh: string[] = [];
      rawAct((s, ctx) => {
        const r = claimAchievements(s, ctx.today);
        fresh = r.fresh.map((a) => `${a.emoji} ¡Logro: ${a.name}! +${a.reward} gotas`);
        return r.state;
      });
      if (fresh.length) setTimeout(() => setToast(fresh.join(' · ')), msg ? 3000 : 0);
      return msg;
    },
    [rawAct],
  );

  const openAction = useCallback((a: string) => {
    if (a === 'add') {
      setPreset(undefined);
      setEditing(undefined);
      setCapture({});
      setModal('capture');
    }
    if (a === 'energy') setModal('energy');
    if (a === 'today') setTab('hoy');
    if (a === 'bonsai') setTab('bonsai');
  }, []);

  // nuevo día / volver a la app: recolocar lo pendiente, aplicar lo hecho desde el widget, energía
  const wakeUp = useCallback(async () => {
    setToday(todayKey());
    let moved = 0;
    rawAct((s, ctx) => {
      if (!s.profile) return s;
      if (s.lastOpen === ctx.today) return s;
      const r = rollover(s, ctx);
      moved = r.moved;
      return r.state;
    });
    if (moved > 0) setToast(`Lo que quedó pendiente lo he recolocado (${moved}) Sin culpa.`);

    const actions = await takeWidgetActions();
    const ids = actions.filter((a) => a.type === 'complete').map((a) => a.sessionId);
    if (ids.length) {
      act((s) =>
        ids.reduce(
          (acc, id) => (acc.sessions.find((x) => x.id === id && x.status === 'planned') ? completeSession(acc, id).state : acc),
          s,
        ),
      );
      setToast(`Desde el widget: ${ids.length} ${ids.length === 1 ? 'cosa hecha' : 'cosas hechas'}`);
    }
    // si ya sincronizaste el calendario del iPhone alguna vez, se mantiene al día solo
    if (isNative && stateRef.current.tasks.some((t) => t.source === 'ios')) {
      const events = await readIphoneCalendar(todayKey()).catch(() => null);
      if (events) rawAct((s, ctx) => importEvents(s, events, 'ios', ctx, guessCategory));
    }
  }, [rawAct, act]);

  useEffect(() => {
    wakeUp();
    const onVis = () => document.visibilityState === 'visible' && wakeUp();
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [wakeUp]);

  useEffect(() => {
    onResume(() => wakeUp());
    onOpenUrl(openAction);
    // solo una vez: los listeners nativos viven lo que la app
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // acciones rápidas del icono (web): ?action=add | energy
  useEffect(() => {
    const a = new URLSearchParams(location.search).get('action');
    if (!a || !state.profile) return;
    openAction(a);
    history.replaceState(null, '', location.pathname);
  }, [state.profile, openAction]);

  // widget y avisos siempre al día (con un pequeño retraso para agrupar cambios)
  useEffect(() => {
    const t = setTimeout(() => {
      syncWidget(state, today);
      scheduleNotifications(state, today);
    }, 1200);
    return () => clearTimeout(t);
  }, [state, today]);

  if (!state.profile) {
    return (
      <Welcome
        onDone={(st) => {
          replace(st);
          setTab('hoy');
          setSub(null);
          window.scrollTo({ top: 0 });
        }}
      />
    );
  }

  const finishQuiz = (plan: QuizPlan, drops: number) => {
    setQuiz(false);
    act((s, ctx) => {
      const { wake: _w, bed: _b, works: _wk, workStart: _ws, workEnd: _we, chronotype: _c, name: _n, ...tweaks } = plan.profile;
      let st: AppState = {
        ...s,
        profile: { ...s.profile!, ...tweaks },
        drops: s.drops + drops,
        persona: { id: plan.persona.id, name: plan.persona.name, tagline: plan.persona.tagline, scores: plan.persona.scores },
      };
      const exists = (title: string) => st.tasks.some((t) => !t.archived && t.title.toLowerCase() === title.toLowerCase());
      const fresh = plan.tasks.filter((x) => !exists(x.title));
      for (const task of fresh.filter((x) => x.kind === 'habito')) st = addTask(st, task, ctx).state;
      for (const task of fresh.filter((x) => x.kind !== 'habito')) st = addTask(st, task, ctx).state;
      st = applyValues(st, plan.values, ctx).state;
      return { state: pruneValueBlocks(st), message: `Tu plan ya está adaptado a tu perfil: ${plan.persona.name}. +${drops} gotas para tu bonsái.` };
    });
  };

  const taskOf = (s: Session) => state.tasks.find((x) => x.id === s.taskId);
  /** a las obligaciones, eventos y rutinas no les preguntamos el tiempo: se hacen y punto */
  const asksTime = (s: Session) => {
    const t = taskOf(s);
    return !!t && t.kind !== 'evento' && t.role !== 'obligacion' && !t.routine && !t.source;
  };
  const started = (s: Session) => s.date < today || (s.date === today && s.start <= nowMinutes());
  const celebrate = (msg?: string) => {
    tapFeedback();
    const big = msg?.startsWith('✦');
    setCelebration({ text: big ? msg! : randomDonePhrase(), sub: big ? undefined : msg });
  };
  /** marcar hecho tal cual (lo previsto) */
  const doComplete = (s: Session) => celebrate(act((st) => completeSession(st, s.id)));
  /** desde el check o el «Hecho» rápido: te pregunto cuánto le dedicaste */
  const complete = (s: Session) => (asksTime(s) ? setSpent({ s, mode: 'done' }) : doComplete(s));
  const undo = (s: Session) => act((st) => uncompleteSession(st, s.id));
  const postpone = (s: Session) => {
    if (asksTime(s) && started(s)) setSpent({ s, mode: 'later' });
    else say(act((st, ctx) => postponeWithProgress(st, s.id, 0, ctx)));
  };
  const move = (s: Session) => (asksTime(s) && started(s) ? setSpent({ s, mode: 'move' }) : setMoving(s));
  const pickSpent = (minutes: number) => {
    if (!spent) return;
    const { s, mode } = spent;
    setSpent(null);
    if (mode === 'done' && minutes === s.duration) return doComplete(s);
    if (minutes <= 0) {
      if (mode === 'move') return setMoving(s);
      return say(act((st, ctx) => postponeWithProgress(st, s.id, 0, ctx)));
    }
    const msg = act((st, ctx) => logProgress(st, s.id, minutes, ctx));
    if (mode === 'done' || mode === 'part') celebrate(msg);
    else say(msg);
  };
  const archive = (t: Task) => {
    ask(`¿Eliminar «${t.title}»? Lo que ya hiciste se queda en tu bonsái.`, 'Sí, eliminar', () => {
      act((st) => archiveTask(st, t.id));
      say('Eliminado. Soltar también es avanzar.');
    });
  };
  const onTip = (t: Tip) => {
    if (t.action === 'add-social' || t.action === 'add-bienestar') {
      setPreset(
        t.action === 'add-social'
          ? { category: 'social', kind: 'flexible', minutes: 60, title: 'Quedar con alguien' }
          : { category: 'bienestar', kind: 'flexible', minutes: 20, title: 'Paseo tranquilo' },
      );
      setEditing(undefined);
      setModal('add');
    }
  };

  const exportBackup = async () => {
    const json = JSON.stringify(state, null, 2);
    // dentro de un marco (p. ej. la versión de prueba en Claude) no se pueden descargar archivos
    if (window.top !== window.self) {
      navigator.clipboard
        .writeText(json)
        .then(() => say('Copia copiada al portapapeles ≡ Pégala en una nota para guardarla.'))
        .catch(() => say('Aquí no puedo exportar la copia. En la app de iPhone sí funciona.'));
      return;
    }
    const name = `sereno-copia-${today}.json`;
    const file = new File([json], name, { type: 'application/json' });
    try {
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: 'Copia de Sereno' });
        return;
      }
    } catch {
      /* cancelado: probamos la descarga */
    }
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    say('Copia exportada');
  };

  const importBackup = (json: string) => {
    try {
      const next = hydrate(JSON.parse(json));
      if (!next.profile) throw new Error('sin perfil');
      setModal(null);
      ask('¿Sustituir tus datos actuales por los de la copia?', 'Sí, restaurar', () => {
        replace(next);
        say('Copia restaurada');
      });
    } catch {
      say('Ese archivo no parece una copia de Sereno.');
    }
  };

  return (
    <div className="app">
      <main>
        {tab === 'hoy' && (
          <TodayView
            state={state}
            today={today}
            onComplete={complete}
            onUndo={undo}
            onPostpone={postpone}
            onMove={setMoving}
            onEnergy={() => setModal('energy')}
            onPull={() => say(act((st, ctx) => pullForward(st, ctx)))}
            onTipAction={onTip}
            onRecharge={(id) => say(act((st, ctx) => addRechargeBefore(st, id, ctx)))}
            onOpenMind={() => setModal('mind')}
            onTap={setActing}
            onTapTime={(min) => setAddAt({ date: today, start: min })}
            onTapGap={(gap) => setGapAt({ date: today, gap })}
            onTapBlock={(block, minute) => setBlockAt({ date: today, block, minute })}
            onSettings={() => setTab('ajustes')}
            onTheme={(theme) => rawAct((s) => ({ ...s, theme }))}
            onCapture={(text) => {
              setCapture({ text });
              setModal('capture');
            }}
            onHintSeen={() => rawAct((s) => ({ ...s, seenAddHint: true }))}
            onQuiz={() => setQuiz(true)}
            onApplyCombo={(c) => say(act((st, ctx) => applyCombo(st, c, ctx)))}
            onApplyAll={(cs) =>
              say(
                act((st, ctx) => {
                  let s2 = st;
                  for (const c of cs) s2 = applyCombo(s2, c, ctx).state;
                  return { state: s2, message: `Listo: ${cs.length} combinaciones aplicadas. Llegarás a tu foco con la mente a punto.` };
                }),
              )
            }
            onDrop={(x, start) => say(act((st, ctx) => moveSession(st, x.id, x.date, start, ctx)))}
          />
        )}
        {tab === 'calendario' && (
          <CalendarView
            state={state}
            today={today}
            onTap={setActing}
            onTapBlock={(date, block, minute) => setBlockAt({ date, block, minute })}
            onDrop={(x, date, start) => say(act((st, ctx) => moveSession(st, x.id, date, start, ctx)))}
            onTapGap={(date, gap) => setGapAt({ date, gap })}
            onAddDay={(date) => {
              setCapture({ date });
              setModal('capture');
            }}
          />
        )}
        {tab === 'proyectos' && (
          <ProjectsView
            state={state}
            today={today}
            onOpen={(t) => setOpenedId(t.id)}
            onEdit={(t) => {
              setEditing(t);
              setModal('add');
            }}
            onAdd={(preset) => {
              setCapture({ preset });
              setModal('capture');
            }}
          />
        )}
        {tab === 'armonia' && (
          <div className="view harmony-view">
            <header>
              <p className="eyebrow">Cómo repartes tu vida</p>
              <h1>Tu armonía</h1>
            </header>
            <Harmony
              state={state}
              today={today}
              onPreset={(targets, preset) => say(act((st, ctx) => setAreaTargets(st, targets, preset, ctx)))}
              onReassign={(id, patch) => {
                act((st, ctx) => editTask(st, id, patch, ctx));
                say('Cambiado de área. Las cuentas ya están al día.');
              }}
              onAdd={(t) => say(act((st, ctx) => addTask(st, t, ctx)))}
              onAddOwn={(area) => {
                setCapture({ preset: { kind: 'repite', role: area === 'banalidades' ? 'banalidad' : 'aspiracion' } });
                setModal('capture');
              }}
              onEditTask={(t) => {
                if (t.kind === 'flexible') setOpenedId(t.id);
                else {
                  setEditing(t);
                  setModal('add');
                }
              }}
            />
          </div>
        )}
        {tab === 'bonsai' && <BonsaiView state={state} today={today} onBuy={(id) => say(act((st) => buy(st, id)))} onBreathe={() => setModal('breathe')} />}
        {tab === 'ajustes' && sub === 'valores' && (
          <button className="back-btn" onClick={() => setSub(null)}>
            ‹ Ajustes
          </button>
        )}
        {false && (
          <GoalsView
            state={state}
            today={today}
            onArchive={archive}
            onEdit={(t) => {
              setEditing(t);
              setModal('add');
            }}
            onOpen={(t) => setOpenedId(t.id)}
            onQuickAdd={(sug, routine) =>
              say(
                act((st, ctx) => {
                  const r = addTask(st, recurringToTask(sug, routine), ctx);
                  return { ...r, state: pruneValueBlocks(r.state) };
                }),
              )
            }
            onPatch={(id, patch) => say(act((st, ctx) => editTask(st, id, patch, ctx)))}
            onFix={(id, fix) => say(act((st, ctx) => fixConflict(st, id, fix, ctx)))}
            onCompleteTask={(t) => {
              const next = state.sessions
                .filter((x) => x.taskId === t.id && x.status === 'planned')
                .sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start)[0];
              if (next) complete(next);
            }}
          />
        )}
        {tab === 'ajustes' && sub === 'valores' && (
          <ValuesView
            state={state}
            today={today}
            onQuiz={() => setQuiz(true)}
            onSave={(values, vision) => {
              let created: string[] = [];
              act((st, ctx) => {
                const r = applyValues({ ...st, vision }, values, ctx);
                created = r.created;
                return r.state;
              });
              say(created.length ? `He reservado tiempo para tus valores: ${created.join(' · ')}` : 'Valores guardados. Tus tareas ya los cubren');
            }}
          />
        )}
      </main>

      <button className="fab extended" data-tour="anadir" aria-label="Añadir" onClick={() => openAction('add')}>
        <Icon name="plus" size={24} />
        <span>Añadir tarea</span>
      </button>

      <nav className="tabbar" data-tour="tabs">
        {TABS.map((t) => (
          <button
            key={t.id}
            className={tab === t.id ? 'on' : ''}
            onClick={() => {
              setTab(t.id);
              setSub(null);
              window.scrollTo({ top: 0 });
            }}
          >
            <span className="tab-icon">
              {t.id === 'ajustes' ? <Icon name="gear" size={24} /> : t.id === 'armonia' ? <Icon name="balance" size={24} /> : <TabIcon name={t.id === 'proyectos' ? 'objetivos' : t.id} />}
            </span>
            <span>{t.label}</span>
          </button>
        ))}

      </nav>

      {modal === 'capture' && (
        <SimpleAdd
          key={capture.text ?? capture.date ?? JSON.stringify(capture.preset ?? 'nuevo')}
          state={state}
          preset={capture.preset}
          initialText={capture.text}
          defaultDate={capture.date}
          onClose={() => setModal(null)}
          onAdd={(task, learned) =>
            act((st, ctx) => {
              let s2 = learned ? { ...st, learned: learnCategory(st.learned, learned.title, learned.category) } : st;
              const r = addTask(s2, task, ctx);
              s2 = pruneValueBlocks(r.state);
              return { state: s2, message: r.message };
            })
          }
        />
      )}
      {modal === 'add' && (
        <AddTask
          key={editing?.id ?? 'new'}
          onDelete={(t) => {
            setModal(null);
            setEditing(undefined);
            archive(t);
          }}
          preset={preset}
          editing={editing}
          onClose={() => {
            setModal(null);
            setEditing(undefined);
          }}
          onAdd={(input: NewTaskInput) => {
            setModal(null);
            say(act((st, ctx) => {
              const r = addTask(st, input, ctx);
              return { ...r, state: pruneValueBlocks(r.state) };
            }));
          }}
          onEdit={(id, patch) => {
            setModal(null);
            setEditing(undefined);
            say(act((st, ctx) => editTask(st, id, patch, ctx)));
          }}
        />
      )}
      {acting && (
        <SessionSheet
          state={state}
          session={state.sessions.find((x) => x.id === acting.id) ?? acting}
          today={today}
          onClose={() => setActing(undefined)}
          onComplete={doComplete}
          onUndo={undo}
          onMove={move}
          onPart={(x) => setSpent({ s: x, mode: 'part' })}
          onDuration={(x, min) => say(act((st, ctx) => setSessionDuration(st, x.id, min, ctx)))}
          onNote={(x, note) => act((st) => setSessionNote(st, x.id, note))}
          onToggleStep={(taskId, stepId) =>
            act((st, ctx) => {
              const t = st.tasks.find((x) => x.id === taskId);
              return editTask(st, taskId, { steps: (t?.steps ?? []).map((x) => (x.id === stepId ? { ...x, done: !x.done } : x)) }, ctx).state;
            })
          }
          onDelete={() => {
            const t = state.tasks.find((x) => x.id === acting.taskId);
            if (t) archive(t);
          }}
          onEdit={() => {
            const t = state.tasks.find((x) => x.id === acting.taskId);
            if (!t) return;
            if (t.kind === 'flexible') setOpenedId(t.id);
            else {
              setEditing(t);
              setModal('add');
            }
          }}
        />
      )}
      {addAt && (
        <AddAtSheet
          date={addAt.date}
          start={addAt.start}
          maxMinutes={addAt.max}
          learned={state.learned}
          onClose={() => setAddAt(null)}
          onAdd={(t) => {
            setAddAt(null);
            say(act((st, ctx) => addTask(st, t, ctx)));
          }}
        />
      )}
      {blockAt && (
        <BlockSheet
          profile={state.profile}
          date={blockAt.date}
          block={blockAt.block}
          minute={blockAt.minute}
          onClose={() => setBlockAt(null)}
          onOverride={(patch) => {
            const d = blockAt.date;
            setBlockAt(null);
            say(act((st, ctx) => setDayOverride(st, d, patch, ctx)));
          }}
          onReset={() => {
            const d = blockAt.date;
            setBlockAt(null);
            say(act((st, ctx) => setDayOverride(st, d, null, ctx)));
          }}
          onRemovePause={(start) => {
            const d = blockAt.date;
            setBlockAt(null);
            say(act((st, ctx) => setDayBreaks(st, d, breaksFor(st.profile!, d).filter((b) => b.start !== start), ctx)));
          }}
          onAddAt={(minute) => {
            const d = blockAt.date;
            setBlockAt(null);
            setAddAt({ date: d, start: minute });
          }}
          onOpenRoutine={() => {
            setBlockAt(null);
            setTab('ajustes');
          }}
        />
      )}
      {gapAt && (
        <FillGapSheet
          state={state}
          date={gapAt.date}
          gap={gapAt.gap}
          onClose={() => setGapAt(null)}
          onPlace={(id) => {
            const g = gapAt;
            setGapAt(null);
            say(act((st, ctx) => scheduleOne(st, id, g.date, ctx, { start: g.gap.start, max: g.gap.end - g.gap.start })));
          }}
          onOther={() => {
            const g = gapAt;
            setGapAt(null);
            setAddAt({ date: g.date, start: g.gap.start, max: g.gap.end - g.gap.start });
          }}
        />
      )}
      {openedId && state.tasks.find((t) => t.id === openedId) && (
        <ProjectSheet
          state={state}
          task={state.tasks.find((t) => t.id === openedId)!}
          today={today}
          onClose={() => setOpenedId(undefined)}
          onPatch={(id, patch) => say(act((st, ctx) => editTask(st, id, patch, ctx)))}
          onFix={(id, fix) => say(act((st, ctx) => fixConflict(st, id, fix, ctx)))}
          onDelete={(t) => {
            setOpenedId(undefined);
            archive(t);
          }}
          onEdit={(t) => {
            setOpenedId(undefined);
            setEditing(t);
            setModal('add');
          }}
        />
      )}
      {moving && (
        <MoveSheet
          state={state}
          session={moving}
          today={today}
          onClose={() => setMoving(undefined)}
          onMove={(date, start) => {
            const id = moving.id;
            setMoving(undefined);
            say(act((st, ctx) => moveSession(st, id, date, start, ctx)));
          }}
          onAuto={() => {
            const id = moving.id;
            setMoving(undefined);
            say(act((st, ctx) => autoMove(st, id, ctx)));
          }}

        />
      )}
      {modal === 'energy' && (
        <EnergyCheck
          name={state.profile.name}
          initial={state.energy[today]}
          breaks={isWorkDay(state.profile, today) ? breaksFor(state.profile, today) : undefined}
          onClose={() => setModal(null)}
          onPick={(v, breaks) => {
            setModal(null);
            const m1 = act((st, ctx) => setEnergy(st, ctx.today, v, ctx));
            const m2 = breaks ? act((st, ctx) => setDayBreaks(st, ctx.today, breaks, ctx)) : undefined;
            say(m2?.startsWith('He puesto') ? `${m1 ?? ''} ${m2}` : m1);
          }}
        />
      )}
      {modal === 'breathe' && (
        <Breathe
          onClose={(earned) => {
            setModal(null);
            if (earned) {
              act((st) => ({ ...st, drops: st.drops + 1 }));
              setCelebration({ text: '+1 gota para tu bonsái', sub: 'Cinco minutos para ti. Así se riega un bonsái.' });
            }
          }}
        />
      )}
      {spent && (
        <TimeSpentSheet
          state={state}
          session={state.sessions.find((x) => x.id === spent.s.id) ?? spent.s}
          mode={spent.mode}
          onPick={pickSpent}
          onClose={() => setSpent(null)}
        />
      )}
      {quiz && <ProfileQuiz name={state.profile.name} onDone={finishQuiz} onClose={() => setQuiz(false)} />}
      {!state.seenTour && !quiz && modal === null && tab === 'hoy' && !celebration && <Tour onClose={() => rawAct((s) => ({ ...s, seenTour: true }))} />}
      {modal === 'mind' && (
        <MindSheet state={state} today={today} onClose={() => setModal(null)} onRecharge={(id) => say(act((st, ctx) => addRechargeBefore(st, id, ctx)))} />
      )}
      {tab === 'ajustes' && !sub && (
        <SettingsView
          page
          extra={
            <button className="set-row" onClick={() => setQuiz(true)}>
              <Icon name="spark" size={18} />
              <span className="grow">
                {state.persona ? `Tu perfil: ${state.persona.name}` : 'Descubre tu perfil'}
                <small>{state.persona ? 'Toca para repetir el test' : '6 preguntas y ajusto tu plan a ti'}</small>
              </span>
              <span className="set-chev">›</span>
            </button>
          }
          palette={state.palette}
          onPalette={setPalette}
          profile={state.profile}
          onClose={() => setModal(null)}
          onSave={(p) => {
            setModal(null);
            act((st, ctx) => replanAll({ ...st, profile: p }, ctx));
            say('Rutina guardada. He reorganizado tu calendario');
          }}
          onReplan={() => {
            setModal(null);
            act((st, ctx) => replanAll(st, ctx));
            say('Calendario reorganizado desde cero');
          }}
          onReset={() => {
            setModal(null);
            reset();
          }}
          onImportIcs={(text) => {
            setModal(null);
            const events = icsToEvents(text, todayKey());
            say(act((st, ctx) => importEvents(st, events, 'ics', ctx, guessCategory)));
          }}
          onSyncIphone={async () => {
            setModal(null);
            const events = await readIphoneCalendar(todayKey()).catch(() => null);
            if (!events) {
              say('Necesito permiso para ver tu calendario: Ajustes del iPhone → Sereno → Calendarios.');
              return;
            }
            say(act((st, ctx) => importEvents(st, events, 'ios', ctx, guessCategory)));
          }}
          onExport={exportBackup}
          onImport={importBackup}
          ask={ask}
        />
      )}

      {question && <Confirm text={question.text} yes={question.yes} onYes={question.onYes} onClose={() => setQuestion(null)} />}
      {celebration && <Celebration text={celebration.text} sub={celebration.sub} onDone={() => setCelebration(null)} />}
      {toast && <Toast text={toast} onDone={() => setToast(null)} />}
    </div>
  );
}
