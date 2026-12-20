import React, { useRef } from 'react';
import { Download, RotateCcw, Save, Upload, Volume2, VolumeX, X } from 'lucide-react';
import { useGameStore } from '../store/useGameStore';

export const SettingsModal: React.FC = () => {
  const showSettings = useGameStore((s) => s.showSettings);
  const soundMuted = useGameStore((s) => s.soundMuted);
  const setShowSettings = useGameStore((s) => s.setShowSettings);
  const toggleMute = useGameStore((s) => s.toggleMute);
  const saveGame = useGameStore((s) => s.saveGame);
  const exportSave = useGameStore((s) => s.exportSave);
  const importSave = useGameStore((s) => s.importSave);
  const resetGame = useGameStore((s) => s.resetGame);
  const fileRef = useRef<HTMLInputElement | null>(null);

  if (!showSettings) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        importSave(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 backdrop-blur-sm animate-fade-in sm:p-4">
      <div className="glass-panel-strong max-h-[90dvh] w-full max-w-sm overflow-y-auto rounded-2xl p-5 custom-scroll">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-bold text-slate-100">
            Ajustes y Guardado
          </h2>
          <button
            type="button"
            onClick={() => setShowSettings(false)}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-1.5 text-xs text-slate-400">
          El progreso se guarda automáticamente cada 15 segundos en tu navegador.
        </p>

        <div className="mt-4 flex flex-col gap-2">
          <button
            type="button"
            onClick={toggleMute}
            className="flex items-center justify-center gap-2 rounded-xl bg-slate-800 px-4 py-2.5 text-xs font-semibold text-slate-200 ring-1 ring-slate-700 transition hover:bg-slate-700"
          >
            {soundMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            {soundMuted ? 'Sonido: Silenciado' : 'Sonido: Activado'}
          </button>

          <button
            type="button"
            onClick={() => {
              saveGame();
              setShowSettings(false);
            }}
            className="flex items-center justify-center gap-2 rounded-xl bg-cyan-500 px-4 py-2.5 text-xs font-bold text-slate-950 transition hover:bg-cyan-400"
          >
            <Save className="h-4 w-4" /> Guardar Ahora
          </button>

          <button
            type="button"
            onClick={exportSave}
            className="flex items-center justify-center gap-2 rounded-xl bg-slate-800 px-4 py-2.5 text-xs font-semibold text-slate-200 ring-1 ring-slate-700 transition hover:bg-slate-700"
          >
            <Download className="h-4 w-4" /> Exportar Respaldo (.json)
          </button>

          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="flex items-center justify-center gap-2 rounded-xl bg-slate-800 px-4 py-2.5 text-xs font-semibold text-slate-200 ring-1 ring-slate-700 transition hover:bg-slate-700"
          >
            <Upload className="h-4 w-4" /> Importar Respaldo (.json)
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json"
            className="hidden"
            onChange={handleFileChange}
          />

          <div className="my-1 border-t border-slate-700/60" />

          <button
            type="button"
            onClick={resetGame}
            className="flex items-center justify-center gap-2 rounded-xl bg-rose-500/15 px-4 py-2.5 text-xs font-bold text-rose-300 ring-1 ring-rose-500/30 transition hover:bg-rose-500/25"
          >
            <RotateCcw className="h-4 w-4" /> Reiniciar Partida
          </button>
        </div>
      </div>
    </div>
  );
};
