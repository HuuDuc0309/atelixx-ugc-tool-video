'use client';

// /admin/files — browse the agent work_space and edit text files (contracts/05 admin files API).
// Folders expand in place; template folders list their own files via /templates/:slug/files.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, FileText, FolderClosed, FolderOpen } from 'lucide-react';
import type { FileTreeEntry, WorkspaceFileInfo } from '@ugc/core';
import { api } from '@/lib/api';
import { errorMessage } from '@/lib/api-error';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { StatusView } from '@/components/ui/status-view';
import { useToast } from '@/components/ui/toast';
import { AdminField, AdminSectionHeader, AdminTextarea } from './admin-controls';
import { FileHistoryPanel, type HistoryEntry } from './file-history';

/** Text files the editor can open (the api returns images as binary). */
const TEXT_EXTENSIONS = ['.md', '.json', '.txt', '.yaml', '.yml'] as const;

export function isTextFile(path: string): boolean {
  const lower = path.toLowerCase();
  return TEXT_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

type FileState = {
  path: string | null;
  content: string;
  savedContent: string;
  loading: boolean;
  saving: boolean;
  error: string | null;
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
  const [expanded, setExpanded] = useState<Record<string, WorkspaceFileInfo[]>>({});
  const [file, setFile] = useState<FileState>({
    path: null,
    content: '',
    savedContent: '',
    loading: false,
    saving: false,
    error: null,
  });
  const [versions, setVersions] = useState<HistoryEntry[]>([]);
  const [versionsLoading, setVersionsLoading] = useState(false);
  const [versionsError, setVersionsError] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);

  const dirty = file.path !== null && file.content !== file.savedContent;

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
      if (dirty && !window.confirm('Có thay đổi chưa lưu. Mở file khác và bỏ thay đổi?')) return;
      setFile({ path, content: '', savedContent: '', loading: true, saving: false, error: null });
      setVersions([]);
      setVersionsError(null);
      try {
        const res = await api.admin.readFile(path);
        setFile({
          path,
          content: res.content,
          savedContent: res.content,
          loading: false,
          saving: false,
          error: null,
        });
      } catch (err) {
        setFile({
          path,
          content: '',
          savedContent: '',
          loading: false,
          saving: false,
          error: errorMessage(err),
        });
      }
    },
    [dirty],
  );

  useEffect(() => {
    void loadTree();
  }, [loadTree]);

  useEffect(() => {
    if (initialPath) void openFile(initialPath);
    // Only on mount / when the deep link changes.
  }, [initialPath]); // eslint-disable-line react-hooks/exhaustive-deps

  async function toggleDir(path: string) {
    if (path in expanded) {
      setExpanded((prev) => {
        const next = { ...prev };
        delete next[path];
        return next;
      });
      return;
    }
    try {
      const res = await api.admin.listTemplateFiles(path);
      setExpanded((prev) => ({ ...prev, [path]: res.files }));
    } catch (err) {
      setTreeError(errorMessage(err));
    }
  }

  async function save() {
    if (!file.path || file.saving) return;
    setFile((prev) => ({ ...prev, saving: true, error: null }));
    try {
      await api.admin.writeFile(file.path, file.content);
      setFile((prev) => ({ ...prev, saving: false, savedContent: prev.content }));
      setVersions([]);
      toast.show('Đã lưu file.', 'success');
    } catch (err) {
      setFile((prev) => ({ ...prev, saving: false, error: errorMessage(err) }));
    }
  }

  async function loadVersions() {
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

  async function restore(entry: HistoryEntry) {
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

  const dirs = useMemo(() => entries.filter((e) => e.type === 'dir'), [entries]);
  const looseFiles = useMemo(() => entries.filter((e) => e.type === 'file'), [entries]);

  function renderFile(path: string, label: string) {
    const selected = file.path === path;
    return (
      <li key={path}>
        <button
          type="button"
          onClick={() => void openFile(path)}
          aria-current={selected ? 'true' : undefined}
          className={`flex w-full items-center gap-1.5 rounded-field px-2 py-1.5 text-left text-small transition hover:bg-surface-2 ${
            selected ? 'bg-primary-soft text-primary' : 'text-text'
          }`}
        >
          <FileText className="size-4 shrink-0 opacity-60" aria-hidden />
          <span className="truncate font-mono">{label}</span>
        </button>
      </li>
    );
  }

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

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-page-title font-extrabold text-text">File agent</h1>
        <p className="text-body text-muted">
          Skill, rule, cấu hình và hướng dẫn mẫu. Sửa xong bấm Lưu — agent dùng ngay, không cần deploy.
        </p>
      </header>

      <div className="grid gap-5 lg:grid-cols-[300px_1fr]">
        <Card title="work_space">
          {treeLoading ? (
            <p className="text-small text-muted">Đang tải…</p>
          ) : entries.length === 0 ? (
            <p className="text-small text-muted">Chưa có file nào.</p>
          ) : (
            <div className="space-y-1">
              {dirs.map((dir) => {
                const open = dir.path in expanded;
                const files = expanded[dir.path] ?? [];
                return (
                  <section key={dir.path} aria-label={dir.path}>
                    <button
                      type="button"
                      onClick={() => void toggleDir(dir.path)}
                      aria-expanded={open}
                      className="flex w-full items-center gap-1.5 rounded-field px-2 py-1.5 text-left text-small font-medium text-text transition hover:bg-surface-2"
                    >
                      {open ? (
                        <ChevronDown className="size-4 shrink-0 opacity-60" aria-hidden />
                      ) : (
                        <ChevronRight className="size-4 shrink-0 opacity-60" aria-hidden />
                      )}
                      {open ? (
                        <FolderOpen className="size-4 shrink-0 opacity-60" aria-hidden />
                      ) : (
                        <FolderClosed className="size-4 shrink-0 opacity-60" aria-hidden />
                      )}
                      <span className="truncate font-mono">{dir.path}</span>
                    </button>
                    {open && (
                      <ul className="mb-2 ml-4 space-y-0.5">
                        {files.length === 0 ? (
                          <li className="px-2 py-1 text-small text-muted">Không có file.</li>
                        ) : (
                          files.map((f) => renderFile(`${dir.path}/${f.path}`, f.path))
                        )}
                      </ul>
                    )}
                  </section>
                );
              })}
              {looseFiles.length > 0 && (
                <ul className="space-y-0.5">{looseFiles.map((f) => renderFile(f.path, f.path))}</ul>
              )}
            </div>
          )}
        </Card>

        <div className="space-y-5">
          {file.path === null ? (
            <Card>
              <StatusView tone="running" title="Chọn một file để sửa" detail="Danh sách ở bên trái." />
            </Card>
          ) : (
            <Card>
              <AdminSectionHeader
                title={file.path}
                hint={
                  isTextFile(file.path)
                    ? 'Mỗi lần lưu tạo bản sao lưu để khôi phục được.'
                    : 'File nhị phân — chỉ xem lịch sử.'
                }
                action={
                  <Button
                    variant="primary"
                    loading={file.saving}
                    disabled={!dirty || !isTextFile(file.path)}
                    onClick={() => void save()}
                  >
                    Lưu
                  </Button>
                }
              />
              {file.error && (
                <p role="alert" className="mb-3 text-small text-danger">
                  {file.error}
                </p>
              )}
              {file.loading ? (
                <p className="text-small text-muted">Đang tải…</p>
              ) : isTextFile(file.path) ? (
                <AdminField label="Nội dung" htmlFor="file-content">
                  <AdminTextarea
                    id="file-content"
                    mono
                    rows={22}
                    value={file.content}
                    onChange={(content) => setFile((prev) => ({ ...prev, content }))}
                  />
                </AdminField>
              ) : (
                <p className="text-small text-muted">Không sửa được file này ở đây.</p>
              )}
            </Card>
          )}

          {file.path !== null && (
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
          )}
        </div>
      </div>
    </div>
  );
}
