'use client';

// VS Code-style file tree (T-905): nested folders, expand/collapse, right-click context menu
// (new file, new folder, rename, delete, copy path), inline name input for create/rename.
// Rows are keyboard reachable; the context menu is also opened from the row's "…" button so
// touch/no-right-click users can do everything.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ChevronRight,
  Copy,
  FilePlus2,
  FileText,
  FolderClosed,
  FolderOpen,
  FolderPlus,
  Image as ImageIcon,
  MoreHorizontal,
  Pencil,
  Trash2,
} from 'lucide-react';
import { cn } from '@/lib/cn';

export type TreeEntry = { path: string; type: 'file' | 'dir' };

/** One row of the tree: a folder (with its children) or a file. */
export type TreeNode = {
  path: string;
  name: string;
  type: 'file' | 'dir';
  children: TreeNode[];
};

const IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp'];

export function isImagePath(path: string): boolean {
  const lower = path.toLowerCase();
  return IMAGE_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

export function isTextPath(path: string): boolean {
  const lower = path.toLowerCase();
  return ['.md', '.json', '.txt', '.yaml', '.yml'].some((ext) => lower.endsWith(ext));
}

/** Flat `{ path, type }` list → nested tree. Paths are work_space-relative. */
export function buildTree(entries: readonly TreeEntry[]): TreeNode[] {
  const dirs = new Map<string, TreeNode>();
  const roots: TreeNode[] = [];

  const node = (path: string, type: 'file' | 'dir'): TreeNode => {
    const existing = dirs.get(path);
    if (existing) return existing;
    const created: TreeNode = { path, name: path.slice(path.lastIndexOf('/') + 1), type, children: [] };
    if (type === 'dir') dirs.set(path, created);
    return created;
  };

  for (const entry of entries) {
    const segments = entry.path.split('/');
    let parentChildren = roots;
    for (let i = 1; i < segments.length; i += 1) {
      const dirPath = segments.slice(0, i).join('/');
      const dir = node(dirPath, 'dir');
      if (!parentChildren.includes(dir)) parentChildren.push(dir);
      parentChildren = dir.children;
    }
    const self = node(entry.path, entry.type);
    if (!parentChildren.includes(self)) parentChildren.push(self);
  }

  const sort = (nodes: TreeNode[]): void => {
    nodes.sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'dir' ? -1 : 1));
    for (const n of nodes) sort(n.children);
  };
  sort(roots);
  return roots;
}

/** Every ancestor folder of `path` (so the tree can reveal a deep-linked file). */
export function ancestorDirs(path: string): string[] {
  const segments = path.split('/');
  const out: string[] = [];
  for (let i = 1; i < segments.length; i += 1) out.push(segments.slice(0, i).join('/'));
  return out;
}

type InlineInput = {
  /** Folder that receives the new entry ('' = work_space root). */
  parent: string;
  kind: 'file' | 'dir' | 'rename';
  /** For rename: the entry being renamed. */
  target?: TreeNode;
};

export type ExplorerTreeProps = {
  entries: readonly TreeEntry[];
  /** Currently open file (highlighted). */
  selected: string | null;
  onOpenFile(path: string): void;
  /** Called after a successful mutation so the parent can reload the tree. */
  onRefresh(): Promise<void>;
  onCreateFile(path: string): Promise<void>;
  onCreateDir(path: string): Promise<void>;
  onRename(path: string, newPath: string): Promise<void>;
  onDelete(node: TreeNode): Promise<void>;
  onError(message: string): void;
};

export function ExplorerTree({
  entries,
  selected,
  onOpenFile,
  onRefresh,
  onCreateFile,
  onCreateDir,
  onRename,
  onDelete,
  onError,
}: ExplorerTreeProps) {
  const tree = useMemo(() => buildTree(entries), [entries]);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [menu, setMenu] = useState<{ x: number; y: number; node: TreeNode | null } | null>(null);
  const [inline, setInline] = useState<InlineInput | null>(null);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // Reveal the deep-linked file.
  useEffect(() => {
    if (!selected) return;
    const ancestors = ancestorDirs(selected);
    setExpanded((prev) => {
      if (ancestors.every((dir) => prev.has(dir))) return prev;
      const next = new Set(prev);
      for (const dir of ancestors) next.add(dir);
      return next;
    });
    // Only when the selection changes.
  }, [selected]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!menu) return;
    const close = (event: MouseEvent): void => {
      if (menuRef.current && event.target instanceof Node && menuRef.current.contains(event.target)) return;
      setMenu(null);
    };
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setMenu(null);
    };
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [menu]);

  function toggle(path: string): void {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }

  function openMenu(event: React.MouseEvent, node: TreeNode | null): void {
    event.preventDefault();
    event.stopPropagation();
    setMenu({ x: event.clientX, y: event.clientY, node });
  }

  function startCreate(parent: string, kind: 'file' | 'dir'): void {
    setMenu(null);
    if (parent && !expanded.has(parent)) toggle(parent);
    setInline({ parent, kind });
    setDraft('');
  }

  function startRename(node: TreeNode): void {
    setMenu(null);
    setInline({ parent: node.path.slice(0, Math.max(0, node.path.lastIndexOf('/'))), kind: 'rename', target: node });
    setDraft(node.name);
  }

  async function submitInline(): Promise<void> {
    if (!inline || busy) return;
    const name = draft.trim();
    if (!name) {
      setInline(null);
      return;
    }
    if (name.includes('/') || name.includes('\\') || name === '.' || name === '..') {
      onError('Tên không được chứa dấu / hoặc \\.');
      return;
    }
    const path = inline.kind === 'rename' ? inline.target!.path : [inline.parent, name].filter(Boolean).join('/');
    const newPath = [inline.parent, name].filter(Boolean).join('/');
    if (inline.kind === 'rename' && newPath === inline.target!.path) {
      setInline(null);
      return;
    }
    setBusy(true);
    try {
      if (inline.kind === 'file') await onCreateFile(path);
      else if (inline.kind === 'dir') await onCreateDir(path);
      else await onRename(inline.target!.path, newPath);
      setInline(null);
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove(node: TreeNode): Promise<void> {
    setMenu(null);
    const question =
      node.type === 'dir' ? `Xoá thư mục "${node.name}"?` : `Xoá tệp "${node.name}"?`;
    if (!window.confirm(question)) return;
    try {
      await onDelete(node);
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    }
  }

  function copyPath(node: TreeNode | null): void {
    setMenu(null);
    const text = node ? node.path : '';
    void (async () => {
      try {
        await navigator.clipboard.writeText(text);
      } catch {
        onError('Trình duyệt không cho copy. Chọn đường dẫn và copy tay.');
      }
    })();
  }

  function renderInline(parent: string, depth: number): ReactNode {
    if (!inline || inline.kind === 'rename' || inline.parent !== parent) return null;
    return (
      <li key="__inline" className="py-0.5" style={{ paddingLeft: depth * 12 }}>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void submitInline();
          }}
        >
          <span className="flex items-center gap-1.5 px-1.5">
            {inline.kind === 'dir' ? (
              <FolderClosed className="size-4 shrink-0 text-primary" aria-hidden />
            ) : (
              <FileText className="size-4 shrink-0 text-primary" aria-hidden />
            )}
            <input
              autoFocus
              value={draft}
              disabled={busy}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') setInline(null);
              }}
              onBlur={() => {
                if (!busy && !draft.trim()) setInline(null);
              }}
              placeholder={inline.kind === 'dir' ? 'ten-thu-muc' : 'ten-tep.md'}
              aria-label={inline.kind === 'dir' ? 'Tên thư mục mới' : 'Tên tệp mới'}
              className="min-w-0 flex-1 rounded border border-primary bg-surface px-1.5 py-1 font-mono text-small text-text outline-none"
            />
          </span>
        </form>
      </li>
    );
  }

  function renderNodes(nodes: readonly TreeNode[], depth: number): ReactNode {
    return nodes.map((node) => {
      const isDir = node.type === 'dir';
      const open = isDir && expanded.has(node.path);
      const active = selected === node.path;
      const renaming = inline?.kind === 'rename' && inline.target?.path === node.path;
      return (
        <li key={node.path}>
          {renaming ? (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void submitInline();
              }}
            >
              <span className="flex items-center gap-1.5 px-1.5" style={{ paddingLeft: depth * 12 + 6 }}>
                {isDir ? (
                  <FolderOpen className="size-4 shrink-0 text-muted" aria-hidden />
                ) : (
                  <FileText className="size-4 shrink-0 text-muted" aria-hidden />
                )}
                <input
                  autoFocus
                  value={draft}
                  disabled={busy}
                  onChange={(event) => setDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') setInline(null);
                  }}
                  aria-label="Tên mới"
                  className="min-w-0 flex-1 rounded border border-primary bg-surface px-1.5 py-1 font-mono text-small text-text outline-none"
                />
              </span>
            </form>
          ) : (
            <div
              role="button"
              tabIndex={0}
              aria-label={node.name}
              aria-current={active ? 'true' : undefined}
              aria-expanded={isDir ? open : undefined}
              onClick={() => (isDir ? toggle(node.path) : onOpenFile(node.path))}
              onDoubleClick={() => (isDir ? undefined : onOpenFile(node.path))}
              onContextMenu={(event) => openMenu(event, node)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  if (isDir) toggle(node.path);
                  else onOpenFile(node.path);
                }
                if (event.key === 'F2') startRename(node);
                if (event.key === 'Delete') void remove(node);
              }}
              className={cn(
                'group flex cursor-pointer items-center gap-1.5 rounded px-1.5 py-1 text-small transition select-none',
                active ? 'bg-primary-soft text-primary' : 'text-text hover:bg-surface-2',
              )}
              style={{ paddingLeft: depth * 12 + 6 }}
            >
              {isDir ? (
                <ChevronRight
                  className={cn('size-3.5 shrink-0 text-muted transition-transform', open && 'rotate-90')}
                  aria-hidden
                />
              ) : (
                <span className="w-3.5 shrink-0" aria-hidden />
              )}
              {isDir ? (
                open ? (
                  <FolderOpen className="size-4 shrink-0 text-muted" aria-hidden />
                ) : (
                  <FolderClosed className="size-4 shrink-0 text-muted" aria-hidden />
                )
              ) : isImagePath(node.path) ? (
                <ImageIcon className="size-4 shrink-0 text-muted" aria-hidden />
              ) : (
                <FileText className="size-4 shrink-0 text-muted" aria-hidden />
              )}
              <span className="truncate font-mono">{node.name}</span>
              <button
                type="button"
                aria-label={`Tuỳ chọn ${node.name}`}
                onClick={(event) => openMenu(event, node)}
                className="ml-auto hidden rounded p-0.5 text-muted hover:text-text group-hover:block focus:block"
              >
                <MoreHorizontal className="size-4" aria-hidden />
              </button>
            </div>
          )}
          {isDir && open && (
            <ul className="space-y-0.5">
              {renderNodes(node.children, depth + 1)}
              {renderInline(node.path, depth + 1)}
            </ul>
          )}
        </li>
      );
    });
  }

  return (
    <>
      <ul
        className="min-h-full space-y-0.5"
        onContextMenu={(event) => {
          // Right-click on empty space: create at the work_space root.
          if (event.target === event.currentTarget) openMenu(event, null);
        }}
      >
        {renderNodes(tree, 0)}
        {renderInline('', 0)}
      </ul>

      {menu && (
        <div
          ref={menuRef}
          role="menu"
          aria-label={menu.node ? `Tuỳ chọn ${menu.node.name}` : 'Tuỳ chọn thư mục gốc'}
          className="fixed z-50 min-w-52 overflow-hidden rounded-field border border-border bg-surface py-1 shadow-lg"
          style={{ left: menu.x, top: menu.y }}
        >
          {menu.node?.type === 'dir' && (
            <>
              <MenuItem icon={<FilePlus2 className="size-4" aria-hidden />} onClick={() => startCreate(menu.node!.path, 'file')}>
                Tệp mới
              </MenuItem>
              <MenuItem icon={<FolderPlus className="size-4" aria-hidden />} onClick={() => startCreate(menu.node!.path, 'dir')}>
                Thư mục mới
              </MenuItem>
              <Separator />
            </>
          )}
          {!menu.node && (
            <>
              <MenuItem icon={<FilePlus2 className="size-4" aria-hidden />} onClick={() => startCreate('', 'file')}>
                Tệp mới
              </MenuItem>
              <MenuItem icon={<FolderPlus className="size-4" aria-hidden />} onClick={() => startCreate('', 'dir')}>
                Thư mục mới
              </MenuItem>
              <Separator />
            </>
          )}
          {menu.node && (
            <>
              <MenuItem icon={<Pencil className="size-4" aria-hidden />} onClick={() => startRename(menu.node!)}>
                Đổi tên
              </MenuItem>
              <MenuItem icon={<Copy className="size-4" aria-hidden />} onClick={() => copyPath(menu.node)}>
                Copy đường dẫn
              </MenuItem>
              <Separator />
              <MenuItem
                icon={<Trash2 className="size-4" aria-hidden />}
                tone="danger"
                onClick={() => void remove(menu.node!)}
              >
                Xoá
              </MenuItem>
            </>
          )}
        </div>
      )}
    </>
  );
}

function MenuItem({
  icon,
  children,
  onClick,
  tone,
}: {
  icon: ReactNode;
  children: ReactNode;
  onClick(): void;
  tone?: 'danger';
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={cn(
        'flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-small transition hover:bg-surface-2',
        tone === 'danger' ? 'text-danger' : 'text-text',
      )}
    >
      {icon}
      {children}
    </button>
  );
}

function Separator() {
  return <div className="my-1 h-px bg-border" role="separator" />;
}
