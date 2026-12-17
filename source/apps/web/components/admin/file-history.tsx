'use client';

// Version history + restore, shared by the template editor and the file editor
// (contracts/05: GET /files/history, POST /files/restore).
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { formatAdminTime } from './template-list';

/** One restorable version; `path` is the file the version belongs to. */
export type HistoryEntry = { path: string; backupPath: string; createdAt: string };

export type FileHistoryPanelProps = {
  title: string;
  hint?: string;
  entries: readonly HistoryEntry[];
  loading: boolean;
  error: string | null;
  restoring: boolean;
  /** Load / reload the history. */
  onLoad(): void;
  onRestore(entry: HistoryEntry): void;
  /** Block restore while the editor has unsaved changes. */
  disabled?: boolean;
  disabledHint?: string;
  /** Shown when the history loaded and is empty. */
  emptyText?: string;
};

export function FileHistoryPanel({
  title,
  hint,
  entries,
  loading,
  error,
  restoring,
  onLoad,
  onRestore,
  disabled = false,
  disabledHint,
  emptyText = 'Chưa có bản cũ nào.',
}: FileHistoryPanelProps) {
  return (
    <Card
      title={title}
      action={
        <Button variant="ghost" loading={loading} onClick={onLoad}>
          Tải lịch sử
        </Button>
      }
    >
      {hint && <p className="mb-3 text-small text-muted">{hint}</p>}
      {disabled && disabledHint && (
        <p className="mb-3 text-small text-muted">{disabledHint}</p>
      )}
      {error && (
        <p role="alert" className="mb-3 text-small text-danger">
          {error}
        </p>
      )}
      {entries.length === 0 ? (
        <p className="text-small text-muted">{loading ? 'Đang tải…' : emptyText}</p>
      ) : (
        <ul className="divide-y divide-border">
          {entries.map((entry) => (
            <li key={entry.backupPath} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <div className="min-w-0">
                <p className="text-body text-text">{formatAdminTime(entry.createdAt)}</p>
                <p className="truncate font-mono text-small text-muted">{entry.backupPath}</p>
              </div>
              <Button
                variant="secondary"
                disabled={disabled || restoring}
                loading={restoring}
                onClick={() => {
                  if (window.confirm('Khôi phục bản này? Bản hiện tại sẽ được sao lưu trước.')) {
                    onRestore(entry);
                  }
                }}
              >
                Khôi phục
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
