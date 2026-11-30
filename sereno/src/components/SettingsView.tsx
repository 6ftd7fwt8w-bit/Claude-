import { useState } from 'react';
import type { Profile } from '../types';
import { isNative } from '../native';
import { ProfileFields } from './Onboarding';
import { Sheet } from './ui';
import { Icon } from './Icons';
import { PalettePicker } from './PalettePicker';
import type { PaletteId } from '../lib/palettes';

export function SettingsView({
  profile,
  onSave,
  onReplan,
  onReset,
  onClose,
  onImportIcs,
  onSyncIphone,
  onExport,
  onImport,
  ask,
  palette,
  onPalette,
  page,
  extra,
}: {
  /** como pestaña (sin hoja flotante) */
  page?: boolean;
  /** bloque extra arriba (perfil, valores…) */
  extra?: React.ReactNode;
  palette?: PaletteId;
  onPalette: (id: PaletteId) => void;
  profile: Profile;
  onSave: (p: Profile) => void;
  onReplan: () => void;
  onReset: () => void;
  onClose: () => void;
  onImportIcs: (text: string) => void;
  onSyncIphone: () => void;
  onExport: () => void;
  onImport: (json: string) => void;
  ask: (text: string, yes: string, onYes: () => void) => void;
}) {
  const [p, setP] = useState(profile);
  const set = (patch: Partial<Profile>) => setP((x) => ({ ...x, ...patch }));
  const readFile = (file: File | undefined, cb: (text: string) => void) => {
    if (!file) return;
    file.text().then(cb);
  };
  const changed = JSON.stringify(p) !== JSON.stringify(profile);
  return (
    <Wrap page={page} onClose={onClose}>
      <div className="set-group">
        <p className="set-title">Tú</p>
        <label className="set-row">
          <Icon name="person" size={18} />
          <span className="grow">Nombre</span>
          <input className="set-input" value={p.name} onChange={(e) => set({ name: e.target.value })} />
        </label>
        {extra}
      </div>

      <div className="set-group">
        <p className="set-title">Tu horario</p>
        <details className="set-details">
          <summary className="set-row">
            <Icon name="sunrise" size={18} />
            <span className="grow">Levantarte, acostarte y desconectar</span>
            <span className="set-chev">›</span>
          </summary>
          {['despertar', 'noche'].map((st) => (
            <div key={st} className="set-body">
              <ProfileFields p={p} set={set} step={st} />
            </div>
          ))}
        </details>
        <details className="set-details">
          <summary className="set-row">
            <Icon name="trabajo" size={18} />
            <span className="grow">Trabajo{p.works ? '' : ' (no trabajas)'}</span>
            <span className="set-chev">›</span>
          </summary>
          {['trabajo', ...(p.works ? ['pausas'] : [])].map((st) => (
            <div key={st} className="set-body">
              <ProfileFields p={p} set={set} step={st} />
            </div>
          ))}
        </details>
        <details className="set-details">
          <summary className="set-row">
            <Icon name="meal" size={18} />
            <span className="grow">Comidas</span>
            <span className="set-chev">›</span>
          </summary>
          <div className="set-body">
            <ProfileFields p={p} set={set} step="comidas" />
          </div>
        </details>
        {changed && (
          <button className="btn primary wide set-save" onClick={() => onSave(p)}>
            Guardar y reorganizar
          </button>
        )}
      </div>

      <div className="set-group">
        <p className="set-title">Ayudas</p>
        <label className="set-row toggle-row">
          <Icon name="spark" size={18} />
          <span className="grow">
            Coach automático
            <small>Combina tus tareas: moverte antes del foco, un paseo después…</small>
          </span>
          <input type="checkbox" className="switch" checked={p.autoCoach !== false} onChange={(e) => onSave({ ...p, autoCoach: e.target.checked })} />
        </label>
        <label className="set-row toggle-row">
          <Icon name="clock" size={18} />
          <span className="grow">
            Avisos amables
            <small>{isNative ? '10 min antes, buenos días y hora de desconectar' : 'Funcionan en la app de iPhone'}</small>
          </span>
          <input type="checkbox" className="switch" checked={p.notifications} onChange={(e) => onSave({ ...p, notifications: e.target.checked })} />
        </label>
      </div>

      <div className="set-group">
        <p className="set-title">Aspecto</p>
        <div className="set-body">
          <PalettePicker value={palette} onChange={onPalette} />
        </div>
      </div>

      <div className="set-group">
        <p className="set-title">Tu otro calendario</p>
        <p className="muted small set-note">Trae tus citas (médico, reuniones, cumpleaños…) para que no te ponga nada encima.</p>
        {isNative && (
          <button className="set-row" onClick={onSyncIphone}>
            <Icon name="calendar" size={18} />
            <span className="grow">Sincronizar con el Calendario del iPhone</span>
            <span className="set-chev">›</span>
          </button>
        )}
        <label className="set-row file-btn">
          <Icon name="calendar" size={18} />
          <span className="grow">Importar archivo .ics (Google, iCloud, Outlook)</span>
          <span className="set-chev">›</span>
          <input type="file" accept=".ics,text/calendar" onChange={(e) => readFile(e.target.files?.[0], onImportIcs)} />
        </label>
      </div>

      <div className="set-group">
        <p className="set-title">Tus datos</p>
        <p className="muted small set-note">Se guardan solo en este dispositivo.</p>
        <button className="set-row" onClick={onExport}>
          <Icon name="drop" size={18} />
          <span className="grow">Exportar copia de seguridad</span>
          <span className="set-chev">›</span>
        </button>
        <label className="set-row file-btn">
          <Icon name="note" size={18} />
          <span className="grow">Restaurar una copia</span>
          <span className="set-chev">›</span>
          <input type="file" accept=".json,application/json" onChange={(e) => readFile(e.target.files?.[0], onImport)} />
        </label>
        <button className="set-row" onClick={onReplan}>
          <Icon name="wand" size={18} />
          <span className="grow">Reorganizar mi calendario desde cero</span>
          <span className="set-chev">›</span>
        </button>
        <button className="set-row danger" onClick={() => ask('¿Borrar todos tus datos de Sereno? No se puede deshacer.', 'Sí, borrar todo', onReset)}>
          <Icon name="trash" size={18} />
          <span className="grow">Borrar todos mis datos</span>
        </button>
      </div>
    </Wrap>
  );
}

function Wrap({ page, onClose, children }: { page?: boolean; onClose: () => void; children: React.ReactNode }) {
  if (!page)
    return (
      <Sheet title="Tu rutina" onClose={onClose}>
        {children}
      </Sheet>
    );
  return (
    <div className="view settings-page">
      <header>
        <p className="eyebrow">Tu rutina y tus cosas</p>
        <h1>Ajustes</h1>
      </header>
      {children}
    </div>
  );
}
