import { useEffect, useRef } from 'react';
import type { AppSettings, BoardTheme, BotReplyMode } from '../types/chess';

interface SettingsDialogProps {
  open: boolean;
  settings: AppSettings;
  onUpdate: (next: AppSettings) => void;
  onClose: () => void;
}

export function SettingsDialog({ open, settings, onUpdate, onClose }: SettingsDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Fallback for browsers without native closedby="any" (e.g. Safari)
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if ('closedBy' in HTMLDialogElement.prototype) return;

    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };

    let pressedOutside = false;
    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) dialog.close();
    };
    dialog.addEventListener('pointerdown', onDown);
    dialog.addEventListener('pointerup', onUp);
    return () => {
      dialog.removeEventListener('pointerdown', onDown);
      dialog.removeEventListener('pointerup', onUp);
    };
  }, []);

  const handleClose = () => {
    const dialog = dialogRef.current;
    if (dialog) dialog.returnValue = '';
    onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      className="settings-dialog"
      aria-labelledby="settings-title"
      {...({ closedby: 'any' } as Record<string, string>)}
      onClose={handleClose}
    >
      <div className="dialog-header">
        <h1 id="settings-title" className="dialog-title">
          Einstellungen
        </h1>
        <form method="dialog">
          <button type="submit" className="dialog-close-btn" aria-label="Einstellungen schließen" autoFocus>
            ✕
          </button>
        </form>
      </div>

      <div className="dialog-body">
        <div className="setting-group">
          <label htmlFor="board-theme-select" className="setting-label">
            Brett-Farbschema
          </label>
          <select
            id="board-theme-select"
            className="setting-select"
            value={settings.boardTheme}
            onChange={(e) => onUpdate({ ...settings, boardTheme: e.target.value as BoardTheme })}
          >
            <option value="classic-green">Klassisch Grün (Chess.com)</option>
            <option value="tournament-brown">Turnier Braun</option>
            <option value="ice-blue">Eisblau</option>
          </select>
        </div>

        <div className="setting-group">
          <label htmlFor="bot-mode-select" className="setting-label">
            Antwort-Verhalten des Bots
          </label>
          <select
            id="bot-mode-select"
            className="setting-select"
            value={settings.botReplyMode}
            onChange={(e) => onUpdate({ ...settings, botReplyMode: e.target.value as BotReplyMode })}
          >
            <option value="weighted">Übliche Gegnerzüge (realistisch gewichtet)</option>
            <option value="most_common">Immer häufigste Antwort (#1)</option>
            <option value="varied">Variantenreich (auch Nebenvarianten)</option>
          </select>
        </div>

        <div className="setting-group">
          <label htmlFor="analysis-depth-select" className="setting-label">
            Stockfish-Analysetiefe (offline WASM)
          </label>
          <select
            id="analysis-depth-select"
            className="setting-select"
            value={settings.analysisDepth}
            onChange={(e) =>
              onUpdate({ ...settings, analysisDepth: Number(e.target.value) === 13 ? 13 : 10 })
            }
          >
            <option value={10}>Schnell (Tiefe 10 · empfohlen)</option>
            <option value={13}>Genau (Tiefe 13 · etwas langsamer)</option>
          </select>
        </div>

        <fieldset className="setting-toggles">
          <legend className="setting-label">Anzeige & Feedback</legend>

          <label className="toggle-row" htmlFor="toggle-arrows">
            <input
              id="toggle-arrows"
              type="checkbox"
              checked={settings.showArrows}
              onChange={(e) => onUpdate({ ...settings, showArrows: e.target.checked })}
            />
            <span>Pfeile auf dem Brett anzeigen (Grün = Praxis, Blau = Engine)</span>
          </label>

          <label className="toggle-row" htmlFor="toggle-sound">
            <input
              id="toggle-sound"
              type="checkbox"
              checked={settings.soundEnabled}
              onChange={(e) => onUpdate({ ...settings, soundEnabled: e.target.checked })}
            />
            <span>Zuggeräusche abspielen</span>
          </label>

          <label className="toggle-row" htmlFor="toggle-autocoach">
            <input
              id="toggle-autocoach"
              type="checkbox"
              checked={settings.autoCoach}
              onChange={(e) => onUpdate({ ...settings, autoCoach: e.target.checked })}
            />
            <span>Automatische Coach-Erklärungen nach jedem Zug</span>
          </label>
        </fieldset>
      </div>

      <form method="dialog" className="dialog-footer">
        <button type="submit" className="btn-primary">
          Fertig
        </button>
      </form>
    </dialog>
  );
}
