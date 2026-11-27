import React, { useEffect, useState, useCallback } from 'react';
import {
  History,
  X,
  RotateCcw,
  Download,
  Loader2,
  PlusCircle,
  RefreshCw,
  ShieldCheck,
  AlertTriangle,
  Building2,
  User,
  CalendarClock,
  Trash2
} from 'lucide-react';
import { JournalSnapshotEntry } from '../types/journal';

interface HistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  isAuthenticated: boolean;
  onRequireLogin: () => void;
  loadHistoryEntries: () => Promise<JournalSnapshotEntry[]>;
  onCreateManualSnapshot: () => Promise<void>;
  onRestoreSnapshot: (snapshotId: string) => Promise<boolean>;
  onDownloadSnapshot: (snapshotId: string) => Promise<void>;
  onDeleteSnapshot: (snapshotId: string) => Promise<void>;
  onDeleteOldSnapshots: (keepCount: number) => Promise<void>;
}

function formatDateTimePl(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString('pl-PL', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
  } catch {
    return iso;
  }
}

function formatRelativePl(iso: string): string {
  try {
    const diffMs = Date.now() - new Date(iso).getTime();
    if (Number.isNaN(diffMs) || diffMs < 0) return '';
    const mins = Math.floor(diffMs / 60000);
    if (mins < 1) return 'przed chwilą';
    if (mins < 60) return `${mins} min temu`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours} godz. temu`;
    const days = Math.floor(hours / 24);
    return `${days} dn. temu`;
  } catch {
    return '';
  }
}

export const HistoryModal: React.FC<HistoryModalProps> = ({
  isOpen,
  onClose,
  isAuthenticated,
  onRequireLogin,
  loadHistoryEntries,
  onCreateManualSnapshot,
  onRestoreSnapshot,
  onDownloadSnapshot,
  onDeleteSnapshot,
  onDeleteOldSnapshots
}) => {
  const [entries, setEntries] = useState<JournalSnapshotEntry[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [isCleaningOld, setIsCleaningOld] = useState(false);
  const [confirmRestoreId, setConfirmRestoreId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmCleanOld, setConfirmCleanOld] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const list = await loadHistoryEntries();
      setEntries(list);
    } catch (err) {
      console.error('Failed to load history entries:', err);
      setErrorMsg('Nie udało się pobrać listy kopii zapasowych.');
    } finally {
      setIsLoading(false);
    }
  }, [loadHistoryEntries]);

  useEffect(() => {
    if (isOpen) {
      setConfirmRestoreId(null);
      setConfirmDeleteId(null);
      setConfirmCleanOld(false);
      refresh();
    }
  }, [isOpen, refresh]);

  if (!isOpen) return null;

  const handleManualBackup = async () => {
    if (!isAuthenticated) {
      onRequireLogin();
      return;
    }
    setIsCreating(true);
    try {
      await onCreateManualSnapshot();
      await refresh();
    } finally {
      setIsCreating(false);
    }
  };

  const handleConfirmRestore = async (id: string) => {
    if (!isAuthenticated) {
      onRequireLogin();
      return;
    }
    setBusyId(id);
    try {
      const ok = await onRestoreSnapshot(id);
      if (ok) {
        setConfirmRestoreId(null);
        await refresh();
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async (id: string) => {
    if (!isAuthenticated) {
      onRequireLogin();
      return;
    }
    setBusyId(id);
    try {
      await onDeleteSnapshot(id);
      setConfirmDeleteId(null);
      setEntries((prev) => prev.filter((e) => e.id !== id));
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmCleanOld = async () => {
    if (!isAuthenticated) {
      onRequireLogin();
      return;
    }
    setIsCleaningOld(true);
    try {
      await onDeleteOldSnapshots(5);
      setConfirmCleanOld(false);
      await refresh();
    } finally {
      setIsCleaningOld(false);
    }
  };

  const handleDownload = async (id: string) => {
    setBusyId(id);
    try {
      await onDownloadSnapshot(id);
    } finally {
      setBusyId(null);
    }
  };

  const confirmTarget = entries.find((e) => e.id === confirmRestoreId) || null;
  const confirmDeleteTarget = entries.find((e) => e.id === confirmDeleteId) || null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm animate-in fade-in"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-5 sm:p-6 shadow-2xl relative max-h-[90vh] flex flex-col text-slate-900 dark:text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start sm:items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20">
              <History className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-bold">
                Historia zmian i kopie zapasowe
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Automatyczne punkty przywracania w chmurze Firebase i pamięci lokalnej
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-white rounded-xl transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Info & Action Bar */}
        <div className="my-4 p-3.5 rounded-2xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
          <div className="flex items-start gap-2.5 text-xs text-emerald-900 dark:text-emerald-200">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              System automatycznie zapisuje kopię przed edycją, usunięciem miesiąca oraz importem JSON. Możesz przywrócić dowolną wersję lub usunąć stare kopie.
            </p>
          </div>
          <div className="flex items-center flex-wrap gap-2 shrink-0">
            <button
              type="button"
              onClick={refresh}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer disabled:opacity-50"
              title="Odśwież listę"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Odśwież</span>
            </button>
            {entries.length > 5 && (
              <button
                type="button"
                onClick={() => {
                  if (!isAuthenticated) {
                    onRequireLogin();
                    return;
                  }
                  setConfirmRestoreId(null);
                  setConfirmDeleteId(null);
                  setConfirmCleanOld(true);
                }}
                disabled={isCleaningOld}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 hover:bg-rose-100 dark:hover:bg-rose-900/60 transition-colors cursor-pointer disabled:opacity-50"
                title="Usuń starsze kopie i zostaw 5 najnowszych"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Wyczyść stare</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleManualBackup}
              disabled={isCreating}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm shadow-indigo-600/20 transition-all cursor-pointer active:scale-95 disabled:opacity-50"
            >
              {isCreating ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <PlusCircle className="w-3.5 h-3.5" />
              )}
              <span>Utwórz kopię teraz</span>
            </button>
          </div>
        </div>

        {/* Inline Restore Confirmation Banner */}
        {confirmTarget && (
          <div className="mb-4 p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/70 space-y-3 shrink-0">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-1 text-xs">
                <p className="font-bold text-amber-950 dark:text-amber-200">
                  Przywrócić wersję z dnia {formatDateTimePl(confirmTarget.createdAt)}?
                </p>
                <p className="text-amber-800 dark:text-amber-300/90 leading-relaxed">
                  Obecny stan zostanie najpierw zapisany w historii jako kopia bezpieczeństwa, a następnie zastąpiony wybraną wersją („{confirmTarget.action}”) w chmurze i w aplikacji.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmRestoreId(null)}
                disabled={busyId === confirmTarget.id}
                className="px-3 py-1.5 rounded-xl text-xs font-medium bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
              >
                Anuluj
              </button>
              <button
                type="button"
                onClick={() => handleConfirmRestore(confirmTarget.id)}
                disabled={busyId === confirmTarget.id}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-amber-600 hover:bg-amber-500 text-white shadow-sm cursor-pointer disabled:opacity-50"
              >
                {busyId === confirmTarget.id ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RotateCcw className="w-3.5 h-3.5" />
                )}
                <span>Tak, przywróć tę wersję</span>
              </button>
            </div>
          </div>
        )}

        {/* Inline Single Delete Confirmation Banner */}
        {confirmDeleteTarget && (
          <div className="mb-4 p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-700/70 space-y-3 shrink-0">
            <div className="flex items-start gap-3">
              <Trash2 className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <div className="space-y-1 text-xs">
                <p className="font-bold text-rose-950 dark:text-rose-200">
                  Usunąć kopię z dnia {formatDateTimePl(confirmDeleteTarget.createdAt)}?
                </p>
                <p className="text-rose-800 dark:text-rose-300/90 leading-relaxed">
                  Kopia („{confirmDeleteTarget.action}”) zostanie trwale usunięta z historii zmian i chmury Firebase. Aktualny stan dziennika pozostanie bez zmian.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                disabled={busyId === confirmDeleteTarget.id}
                className="px-3 py-1.5 rounded-xl text-xs font-medium bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
              >
                Anuluj
              </button>
              <button
                type="button"
                onClick={() => handleConfirmDelete(confirmDeleteTarget.id)}
                disabled={busyId === confirmDeleteTarget.id}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white shadow-sm cursor-pointer disabled:opacity-50"
              >
                {busyId === confirmDeleteTarget.id ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Trash2 className="w-3.5 h-3.5" />
                )}
                <span>Usuń kopię</span>
              </button>
            </div>
          </div>
        )}

        {/* Inline Bulk Cleanup Confirmation Banner */}
        {confirmCleanOld && (
          <div className="mb-4 p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-700/70 space-y-3 shrink-0">
            <div className="flex items-start gap-3">
              <Trash2 className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <div className="space-y-1 text-xs">
                <p className="font-bold text-rose-950 dark:text-rose-200">
                  Usunąć {entries.length - 5} starszych kopii zapasowych?
                </p>
                <p className="text-rose-800 dark:text-rose-300/90 leading-relaxed">
                  5 najnowszych punktów przywracania zostanie zachowanych, a starsze zostaną usunięte z historii.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmCleanOld(false)}
                disabled={isCleaningOld}
                className="px-3 py-1.5 rounded-xl text-xs font-medium bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
              >
                Anuluj
              </button>
              <button
                type="button"
                onClick={handleConfirmCleanOld}
                disabled={isCleaningOld}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white shadow-sm cursor-pointer disabled:opacity-50"
              >
                {isCleaningOld ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Trash2 className="w-3.5 h-3.5" />
                )}
                <span>Wyczyść starsze</span>
              </button>
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="mb-3 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 shrink-0">
            {errorMsg}
          </div>
        )}

        {/* Snapshots List */}
        <div className="flex-1 overflow-y-auto pr-1 space-y-2.5 min-h-[200px]">
          {isLoading && entries.length === 0 ? (
            <div className="py-12 flex flex-col items-center justify-center text-slate-400 gap-2">
              <Loader2 className="w-6 h-6 animate-spin text-indigo-500" />
              <span className="text-xs">Ładowanie historii zmian...</span>
            </div>
          ) : entries.length === 0 ? (
            <div className="py-12 text-center space-y-2 border border-dashed border-slate-200 dark:border-slate-800 rounded-2xl">
              <CalendarClock className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                Brak zapisanych punktów historii
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                Kliknij „Utwórz kopię teraz” lub wprowadź zmianę w dzienniku — od tej pory każda sesja edycji będzie automatycznie zapisywana.
              </p>
            </div>
          ) : (
            entries.map((entry, idx) => {
              const rel = formatRelativePl(entry.createdAt);
              const isBusy = busyId === entry.id;
              return (
                <div
                  key={entry.id}
                  className="p-3.5 rounded-2xl bg-slate-50/80 dark:bg-slate-950/60 border border-slate-200/90 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-700/70 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-center flex-wrap gap-2">
                      {idx === 0 && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25">
                          Najnowsza
                        </span>
                      )}
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                          entry.workspace === 'private'
                            ? 'bg-purple-500/10 text-purple-700 dark:text-purple-300 border-purple-500/20'
                            : 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/20'
                        }`}
                      >
                        {entry.workspace === 'private' ? (
                          <User className="w-3 h-3" />
                        ) : (
                          <Building2 className="w-3 h-3" />
                        )}
                        {entry.workspace === 'private' ? 'Prywatna' : 'Jagodno'}
                      </span>
                      <span className="text-xs font-mono font-semibold text-slate-700 dark:text-slate-200">
                        {formatDateTimePl(entry.createdAt)}
                      </span>
                      {rel && (
                        <span className="text-[11px] text-slate-400">({rel})</span>
                      )}
                    </div>

                    <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {entry.action}
                    </p>

                    <div className="flex items-center flex-wrap gap-2 text-[11px] text-slate-600 dark:text-slate-400">
                      <span className="px-2 py-0.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                        Jagodno: <strong>{entry.summary?.jagodnoLessonsCount ?? 0}</strong> lekcji •{' '}
                        <strong className="font-mono">
                          {(entry.summary?.jagodnoTotal ?? 0).toLocaleString('pl-PL')} zł
                        </strong>
                      </span>
                      <span className="px-2 py-0.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                        Prywatna: <strong>{entry.summary?.privateLessonsCount ?? 0}</strong> lekcji •{' '}
                        <strong className="font-mono">
                          {(entry.summary?.privateTotal ?? 0).toLocaleString('pl-PL')} zł
                        </strong>
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleDownload(entry.id)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer disabled:opacity-50"
                      title="Pobierz tę wersję jako plik JSON"
                    >
                      <Download className="w-3.5 h-3.5 text-blue-500" />
                      <span>JSON</span>
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        if (!isAuthenticated) {
                          onRequireLogin();
                        } else {
                          setConfirmDeleteId(null);
                          setConfirmCleanOld(false);
                          setConfirmRestoreId(entry.id);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-amber-500/15 hover:bg-amber-500/25 text-amber-800 dark:text-amber-300 border border-amber-500/30 transition-colors cursor-pointer disabled:opacity-50"
                      title={
                        isAuthenticated
                          ? 'Przywróć dziennik do tego punktu'
                          : 'Zaloguj się, aby przywrócić'
                      }
                    >
                      {isBusy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <RotateCcw className="w-3.5 h-3.5" />
                      )}
                      <span>Przywróć</span>
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        if (!isAuthenticated) {
                          onRequireLogin();
                        } else {
                          setConfirmRestoreId(null);
                          setConfirmCleanOld(false);
                          setConfirmDeleteId(entry.id);
                        }
                      }}
                      className="inline-flex items-center justify-center p-1.5 rounded-xl text-xs font-medium bg-white dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/60 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 border border-slate-200 dark:border-slate-700 hover:border-rose-300 dark:hover:border-rose-800 transition-colors cursor-pointer disabled:opacity-50"
                      title={
                        isAuthenticated
                          ? 'Usuń tę kopię z historii'
                          : 'Zaloguj się, aby usunąć kopię'
                      }
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
