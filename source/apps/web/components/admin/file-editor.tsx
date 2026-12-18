'use client';

// /admin/files — VS Code-style work_space explorer (contracts/05 admin files API, T-905).
// Left: file tree with a right-click context menu (new file/folder, rename, delete, copy
// path). Right: editor tab with a toolbar (save, reload, copy path) + optional history panel.
// Unsaved changes are guarded on close; template.json / config/agent.json are validated by the
// api (422 with `errors[]`), shown inline without losing the draft.
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Clock,
  Copy,
  FileText,
  FolderOpen,
  RotateCcw,
  Save,
  X,
} from 'lucide-react';
import type { FileTreeEntry } from '@ugc/core';
import { adminFileUrl, api } from '@/lib/api';
import { errorMessage } from '@/lib/api-error';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/button';
import { StatusView } from '@/components/ui/status-view';
import { useToast } from '@/components/ui/toast';
import { ExplorerTree, isImagePath, isTextPath, type TreeNode } from './explorer-tree';
import { FileHistoryPanel, type HistoryEntry } from './file-history';

type FileState = {
  path: string | null;
  content: string;
  savedContent: string;
  loading: boolean;
  saving: boolean;
  error: string | null;
  /** Validation errors from a rejected save (template.json / agent.json). */
  issues: string[];
};

const EMPTY_FILE: FileState = {
  path: null,
  content: '',
  savedContent: '',
  loading: false,
  saving: false,
  error: null,
  issues: [],
};

export type FileEditorProps = {
  /** Open this work_space path on mount (deep link `?path=`). */
  initialPath?: string;
};

export function FileEditor({ initialPath }: FileEditorProps) {
  const toast = useToast();
  const [entries, setEntries] = useState<FileTreeEntry[]>([]);
  const [treeLoading, setTreeLoading] = useState(true);
  const [treeError, setTreeError] = useState<string | null>(null);
  const [file, setFile] = useState<FileState>(EMPTY_FILE);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [versions, setVersions] = useState<HistoryEntry[]>([]);
  const [versionsLoading, setVersionsLoading] = useState(false);
  const [versionsError, setVersionsError] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);
  const dirty = file.path !== null && file.content !== file.savedContent;
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;

  const loadTree = useCallback(async () => {
    setTreeLoading(true);
    setTreeError(null);
    try {
      const res = await api.admin.fileTree();
      setEntries(res.tree);
    } catch (err) {
      setTreeError(errorMessage(err));
    } finally {
      setTreeLoading(false);
    }
  }, []);

  const openFile = useCallback(
    async (path: string) => {
      if (dirtyRef.current && !window.confirm('Có thay đổi chưa lưu. Mở file khác và bỏ thay đổi?')) return;
      if (path === file.path) return;
      setFile({ ...EMPTY_FILE, path, loading: true });
      setHistoryOpen(false);
      setVersions([]);
      setVersionsError(null);
      try {
        const res = await api.admin.readFile(path);
        setFile({ ...EMPTY_FILE, path, content: res.content, savedContent: res.content });
      } catch (err) {
        setFile({ ...EMPTY_FILE, path, error: errorMessage(err) });
      }
    },
    [file.path],
  );

  useEffect(() => {
    void loadTree();
  }, [loadTree]);

  useEffect(() => {
    if (initialPath) void openFile(initialPath);
    // Only on mount / when the deep link changes.
  }, [initialPath]); // eslint-disable-line react-hooks/exhaustive-deps

  async function save() {
    if (!file.path || file.saving) return;
    setFile((prev) => ({ ...prev, saving: true, error: null, issues: [] }));
    try {
      await api.admin.writeFile(file.path, file.content);
      setFile((prev) => ({ ...prev, saving: false, savedContent: prev.content }));
      toast.show('Đã lưu file.', 'success');
    } catch (err) {
      setFile((prev) => ({
        ...prev,
        saving: false,
        error: errorMessage(err),
        issues: (err as { errors?: string[] }).errors ?? [],
      }));
    }
  }

  function reload(): void {
    if (!file.path) return;
    if (dirty && !window.confirm('Bỏ thay đổi và tải lại file?')) return;
    const path = file.path;
    setFile((prev) => ({ ...prev, loading: true, error: null, issues: [] }));
    void api.admin.readFile(path).then(
      (res) => setFile({ ...EMPTY_FILE, path, content: res.content, savedContent: res.content }),
      (err) => setFile((prev) => ({ ...prev, loading: false, error: errorMessage(err) })),
    );
  }

  function closeTab(): void {
    if (dirty && !window.confirm('Có thay đổi chưa lưu. Đóng và bỏ thay đổi?')) return;
    setFile(EMPTY_FILE);
    setHistoryOpen(false);
  }

  async function copyPath(path: string | null): Promise<void> {
    if (!path) return;
    try {
      await navigator.clipboard.writeText(path);
      toast.show('Đã copy đường dẫn.', 'success');
    } catch {
      toast.show('Trình duyệt không cho copy.', 'error');
    }
  }

  async function loadVersions(): Promise<void> {
    const path = file.path;
    if (!path) return;
    setVersionsLoading(true);
    setVersionsError(null);
    try {
      const res = await api.admin.fileHistory(path);
      setVersions(res.versions.map((v) => ({ ...v, path })));
    } catch (err) {
      setVersionsError(errorMessage(err));
    } finally {
      setVersionsLoading(false);
    }
  }

  async function restore(entry: HistoryEntry): Promise<void> {
    setRestoring(true);
    setVersionsError(null);
    try {
      await api.admin.restoreFile(entry.path, entry.backupPath);
      const res = await api.admin.readFile(entry.path);
      setFile((prev) => ({ ...prev, content: res.content, savedContent: res.content }));
      toast.show('Đã khôi phục bản cũ.', 'success');
      setVersions([]);
    } catch (err) {
      setVersionsError(errorMessage(err));
    } finally {
      setRestoring(false);
    }
  }

  // --- tree mutations (T-905) ----------------------------------------------------------

  async function createFile(path: string): Promise<void> {
    await api.admin.writeFile(path, '');
    toast.show('Đã tạo tệp.', 'success');
    await openFile(path);
  }

  async function createDir(path: string): Promise<void> {
    await api.admin.createDir(path);
    toast.show('Đã tạo thư mục.', 'success');
  }

  async function rename(path: string, newPath: string): Promise<void> {
    await api.admin.renamePath(path, newPath);
    toast.show('Đã đổi tên.', 'success');
    if (file.path === path) {
      // Keep the same content under the new name.
      setFile((prev) => ({ ...prev, path: newPath }));
    }
  }

  async function remove(node: TreeNode): Promise<void> {
    await api.admin.deleteFile(node.path);
    toast.show(node.type === 'dir' ? 'Đã xoá thư mục.' : 'Đã xoá tệp.', 'success');
    if (file.path === node.path) setFile(EMPTY_FILE);
  }

  function onError(message: string): void {
    toast.show(message, 'error');
  }

  // --- render ---------------------------------------------------------------------------

  if (treeError && entries.length === 0) {
    return (
      <StatusView
        tone="error"
        title="Không tải được danh sách file"
        detail={treeError}
        actions={<Button onClick={() => void loadTree()}>Thử lại</Button>}
      />
    );
  }

  const showText = file.path !== null && isTextPath(file.path);
  const showImage = file.path !== null && isImagePath(file.path);

  return (
    <div className="flex h-[calc(100dvh-9rem)] min-h-[520px] flex-col overflow-hidden rounded-card border border-border bg-surface">
      {/* Title bar */}
      <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-2">
        <p className="flex items-center gap-2 text-small font-semibold text-text">
          <FolderOpen className="size-4 text-primary" aria-hidden />
          work_space
        </p>
        <p className="text-small text-muted">Chuột phải để tạo, đổi tên, xoá</p>
      </div>

      <div className="flex min-h-0 flex-1">
        {/* Explorer */}
        <aside
          aria-label="Cây thư mục"
          className="w-64 shrink-0 overflow-auto border-r border-border p-2 sm:w-72"
        >
          {treeLoading ? (
            <p className="px-1.5 py-2 text-small text-muted">Đang tải…</p>
          ) : entries.length === 0 ? (
            <p className="px-1.5 py-2 text-small text-muted">Chưa có file nào.</p>
          ) : (
            <ExplorerTree
              entries={entries}
              selected={file.path}
              onOpenFile={(path) => void openFile(path)}
              onRefresh={loadTree}
              onCreateFile={createFile}
              onCreateDir={createDir}
              onRename={rename}
              onDelete={remove}
              onError={onError}
            />
          )}
        </aside>

        {/* Editor area */}
        <section className="flex min-w-0 flex-1 flex-col">
          {file.path === null ? (
            <div className="flex flex-1 items-center justify-center p-6">
              <StatusView tone="running" title="Chọn một file để sửa" detail="Danh sách ở bên trái." />
            </div>
          ) : (
            <>
              {/* Tab */}
              <div className="flex items-center border-b border-border bg-surface-2">
                <div className="flex min-w-0 items-center gap-2 border-r border-border px-3 py-2">
                  <FileText className="size-4 shrink-0 text-muted" aria-hidden />
                  <span className="truncate font-mono text-small text-text" title={file.path}>
                    {file.path}
                  </span>
                  {dirty && <span className="size-1.5 shrink-0 rounded-full bg-primary" aria-label="Chưa lưu" />}
                  <button
                    type="button"
                    onClick={closeTab}
                    aria-label="Đóng file"
                    className="rounded p-0.5 text-muted hover:bg-border hover:text-text"
                  >
                    <X className="size-4" aria-hidden />
                  </button>
                </div>
                <div className="flex items-center gap-1 px-2">
                  <ToolButton label="Copy đường dẫn" onClick={() => void copyPath(file.path)}>
                    <Copy className="size-4" aria-hidden />
                  </ToolButton>
                  <ToolButton label="Tải lại" onClick={reload}>
                    <RotateCcw className="size-4" aria-hidden />
                  </ToolButton>
                  <ToolButton
                    label="Lịch sử"
                    active={historyOpen}
                    onClick={() => {
                      setHistoryOpen((open) => !open);
                      if (!historyOpen) void loadVersions();
                    }}
                  >
                    <Clock className="size-4" aria-hidden />
                  </ToolButton>
                  {showText && (
                    <Button
                      size="md"
                      variant="primary"
                      loading={file.saving}
                      disabled={!dirty}
                      icon={<Save className="size-4" aria-hidden />}
                      onClick={() => void save()}
                      className="ml-1"
                    >
                      Lưu
                    </Button>
                  )}
                </div>
              </div>

              {/* Body */}
              <div className="min-h-0 flex-1 overflow-auto">
                {file.loading ? (
                  <p className="p-4 text-small text-muted">Đang tải…</p>
                ) : showImage ? (
                  <div className="p-4">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={adminFileUrl(file.path!)}
                      alt={file.path!}
                      className="max-h-full max-w-full rounded-field border border-border object-contain"
                    />
                  </div>
                ) : showText ? (
                  <>
                    {(file.error || file.issues.length > 0) && (
                      <div role="alert" className="mx-4 mt-3 rounded-field border border-danger/40 bg-danger/10 p-3">
                        {file.error && <p className="text-small text-danger">{file.error}</p>}
                        {file.issues.length > 0 && (
                          <ul className="mt-1 space-y-0.5">
                            {file.issues.map((issue) => (
                              <li key={issue} className="flex items-start gap-1.5 font-mono text-small text-danger">
                                <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                                {issue}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                    <textarea
                      aria-label="Nội dung file"
                      value={file.content}
                      onChange={(event) =>
                        setFile((prev) => ({ ...prev, content: event.target.value, error: null, issues: [] }))
                      }
                      spellCheck={false}
                      className="block size-full min-h-[420px] resize-none bg-transparent p-4 font-mono text-small leading-relaxed text-text outline-none"
                    />
                  </>
                ) : (
                  <div className="p-4">
                    <p className="text-small text-muted">Không xem trước được loại file này.</p>
                    {file.error && <p className="mt-2 text-small text-danger">{file.error}</p>}
                  </div>
                )}
              </div>

              {historyOpen && (
                <div className="max-h-64 overflow-auto border-t border-border p-3">
                  <FileHistoryPanel
                    title="Lịch sử file"
                    entries={versions}
                    loading={versionsLoading}
                    error={versionsError}
                    restoring={restoring}
                    onLoad={() => void loadVersions()}
                    onRestore={(entry) => void restore(entry)}
                    disabled={dirty}
                    disabledHint="Lưu hoặc bỏ thay đổi hiện tại trước khi khôi phục."
                  />
                </div>
              )}
            </>
          )}
        </section>
      </div>

      {/* Status bar */}
      <div className="flex items-center justify-between gap-3 border-t border-border px-3 py-1 text-small text-muted">
        <span className="truncate font-mono">{file.path ?? '—'}</span>
        <span className="flex items-center gap-1.5">
          {dirty ? (
            <>
              <span className="size-1.5 rounded-full bg-primary" aria-hidden />
              Chưa lưu
            </>
          ) : file.path ? (
            <>
              <Check className="size-3.5 text-success" aria-hidden />
              Đã lưu
            </>
          ) : null}
        </span>
      </div>
    </div>
  );
}

function ToolButton({
  label,
  onClick,
  active = false,
  children,
}: {
  label: string;
  onClick(): void;
  active?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      aria-pressed={active}
      className={cn(
        'rounded p-1.5 transition hover:bg-border',
        active ? 'bg-primary-soft text-primary' : 'text-muted hover:text-text',
      )}
    >
      {children}
    </button>
  );
}
