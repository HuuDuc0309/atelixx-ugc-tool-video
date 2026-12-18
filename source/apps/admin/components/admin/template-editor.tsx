'use client';

// Template editor for /templates/[slug] (contracts/01-template.md, 05, 13 §6).
// Three tabs over one draft:
//   Nội dung   — structured template.json form (display info, inputSchema, video/agent model)
//   Hướng dẫn  — instructions.md (monospace textarea) + cover upload
//   Phiên bản  — file history + restore
// One primary "Lưu"; leaving with unsaved changes is guarded.
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  FIELD_KEY_REGEX,
  type AdminVideoModelDto,
  type ImageSlot,
  type LlmModelDto,
  type Template,
  type TextField,
} from '@ugc/core';
import { adminFileUrl, api } from '@/lib/api';
import { errorMessage, isApiError } from '@/lib/api-error';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { StatusView } from '@/components/ui/status-view';
import { useToast } from '@/components/ui/toast';
import {
  AdminCheckbox,
  AdminField,
  AdminSectionHeader,
  AdminSelect,
  AdminTextInput,
  AdminTextarea,
} from './admin-controls';
import { FileHistoryPanel, type HistoryEntry } from './file-history';
import { slugError } from './template-list';
import {
  draftFromAdminDto,
  durationHint,
  durationOptions,
  findVideoModel,
  issueMap,
  issuesFromServerErrors,
  toTemplateJson,
  validateTemplateDraft,
  type TemplateIssueMap,
} from './template-draft';

/** `<option>` value for "agent model = null" (falls back to config/agent.json). */
const DEFAULT_AGENT = '__default__';

type Tab = 'content' | 'instructions' | 'versions';
type Saved = { templateJson: string; instructions: string };

const TABS: ReadonlyArray<{ id: Tab; label: string }> = [
  { id: 'content', label: 'Nội dung' },
  { id: 'instructions', label: 'Hướng dẫn' },
  { id: 'versions', label: 'Phiên bản' },
];

/** Skill names available in the work_space: `.claude/skills/<name>/SKILL.md`. */
export function skillOptionsFromTree(paths: readonly string[]): string[] {
  const names = paths
    .map((path) => /^\.claude\/skills\/([^/]+)\/SKILL\.md$/.exec(path)?.[1])
    .filter((name): name is string => Boolean(name));
  return [...new Set(names)].sort();
}

/** Rule files available in the work_space: `rules/<name>.md`. */
export function ruleOptionsFromTree(paths: readonly string[]): string[] {
  const names = paths
    .map((path) => /^rules\/([^/]+\.md)$/.exec(path)?.[1])
    .filter((name): name is string => Boolean(name));
  return [...new Set(names)].sort();
}

function toggle(list: readonly string[], value: string): string[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

function parseList(text: string): string[] {
  return text
    .split(/[\s,]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

/** Field key check for the inline "thêm mục" rows (Vietnamese, admin only). */
export function newFieldKeyError(key: string, existing: readonly string[]): string | null {
  if (!key) return 'Nhập mã mục.';
  if (!FIELD_KEY_REGEX.test(key)) return 'Bắt đầu bằng chữ, chỉ chữ/số/gạch dưới, tối đa 40 ký tự.';
  if (existing.includes(key)) return 'Mã này đã dùng.';
  return null;
}

function defaultTextField(): TextField {
  return { key: '', label: '', required: false, maxLength: 200, multiline: false };
}

function defaultImageSlot(): ImageSlot {
  return { key: '', label: '', min: 1, max: 1 };
}

export function TemplateEditor({ slug }: { slug: string }) {
  const toast = useToast();
  const [attempt, setAttempt] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  const [draft, setDraft] = useState<Template | null>(null);
  const [instructions, setInstructions] = useState('');
  const [saved, setSaved] = useState<Saved | null>(null);
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
  const [coverUploading, setCoverUploading] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewUploading, setPreviewUploading] = useState(false);
  const [videoModels, setVideoModels] = useState<AdminVideoModelDto[]>([]);
  const [llmModels, setLlmModels] = useState<LlmModelDto[]>([]);

  const [tab, setTab] = useState<Tab>('content');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [issues, setIssues] = useState<TemplateIssueMap>({});
  const [newField, setNewField] = useState<TextField>(defaultTextField);
  const [newFieldError, setNewFieldError] = useState<string | null>(null);
  const [newSlot, setNewSlot] = useState<ImageSlot>(defaultImageSlot);
  const [newSlotError, setNewSlotError] = useState<string | null>(null);
  const [skillsText, setSkillsText] = useState('');
  const [rulesText, setRulesText] = useState('');

  const [versions, setVersions] = useState<HistoryEntry[]>([]);
  const [versionsLoading, setVersionsLoading] = useState(false);
  const [versionsError, setVersionsError] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);
  const savingRef = useRef(false);

  useEffect(() => {
    let active = true;
    setLoadError(null);
    setLoaded(false);
    Promise.all([
      api.admin.listTemplates(),
      api.admin.listVideoModels(),
      api.admin.listLlmModels().catch(() => ({ models: [] })),
    ])
      .then(async ([list, video, llm]) => {
        if (!active) return;
        const dto = list.templates.find((t) => t.slug === slug);
        if (!dto) {
          setLoadError('Không tìm thấy mẫu này.');
          return;
        }
        const nextDraft = draftFromAdminDto(dto);
        const [instructionsRes, filesRes] = await Promise.all([
          api.admin.readFile(`${slug}/${nextDraft.instructionsFile}`).catch(() => null),
          api.admin.listTemplateFiles(slug).catch(() => null),
        ]);
        if (!active) return;
        const instructionsText = instructionsRes?.content ?? '';
        const hasCover = filesRes?.files.some((f) => f.path === nextDraft.cover) ?? false;
        const hasPreview = filesRes?.files.some((f) => f.path === nextDraft.preview) ?? false;
        setDraft(nextDraft);
        setInstructions(instructionsText);
        setSaved({ templateJson: toTemplateJson(nextDraft), instructions: instructionsText });
        setCoverUrl(nextDraft.cover && hasCover ? adminFileUrl(`${slug}/${nextDraft.cover}`) : null);
        setPreviewUrl(nextDraft.preview && hasPreview ? adminFileUrl(`${slug}/${nextDraft.preview}`) : null);
        setVideoModels(video.models);
        setLlmModels(llm.models);
        setSkillsText(nextDraft.skills.join(', '));
        setRulesText(nextDraft.rules.join(', '));
        setIssues({});
        setSaveError(null);
        setLoaded(true);
      })
      .catch((err) => {
        if (active) setLoadError(errorMessage(err));
      });
    return () => {
      active = false;
    };
  }, [slug, attempt]);

  const dirty = useMemo(() => {
    if (!draft || !saved) return false;
    return toTemplateJson(draft) !== saved.templateJson || instructions !== saved.instructions;
  }, [draft, instructions, saved]);

  // Browser-level guard (reload / close tab / external link).
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  /** In-app navigation guard (next/link does not fire beforeunload). */
  function guardNavigation(event: React.MouseEvent<HTMLAnchorElement>) {
    if (dirty && !window.confirm('Có thay đổi chưa lưu. Rời trang và bỏ thay đổi?')) {
      event.preventDefault();
    }
  }

  function update(patch: Partial<Template>) {
    setDraft((prev) => (prev ? { ...prev, ...patch } : prev));
  }

  function updateInputSchema(patch: Partial<Template['inputSchema']>) {
    setDraft((prev) => (prev ? { ...prev, inputSchema: { ...prev.inputSchema, ...patch } } : prev));
  }

  function patchTextField(index: number, patch: Partial<TextField>) {
    if (!draft) return;
    updateInputSchema({
      textFields: draft.inputSchema.textFields.map((f, i) => (i === index ? { ...f, ...patch } : f)),
    });
  }

  function patchImageSlot(index: number, patch: Partial<ImageSlot>) {
    if (!draft) return;
    updateInputSchema({
      imageSlots: draft.inputSchema.imageSlots.map((s, i) => (i === index ? { ...s, ...patch } : s)),
    });
  }

  function addTextField() {
    if (!draft) return;
    const existing = draft.inputSchema.textFields.map((f) => f.key);
    const problem = newFieldKeyError(newField.key, existing);
    if (problem) return setNewFieldError(problem);
    if (!newField.label.trim()) return setNewFieldError('Nhập nhãn khách thấy.');
    updateInputSchema({ textFields: [...draft.inputSchema.textFields, { ...newField }] });
    setNewField(defaultTextField());
    setNewFieldError(null);
  }

  function addImageSlot() {
    if (!draft) return;
    const existing = [
      ...draft.inputSchema.textFields.map((f) => f.key),
      ...draft.inputSchema.imageSlots.map((s) => s.key),
    ];
    const problem = newFieldKeyError(newSlot.key, existing);
    if (problem) return setNewSlotError(problem);
    if (!newSlot.label.trim()) return setNewSlotError('Nhập nhãn khách thấy.');
    updateInputSchema({ imageSlots: [...draft.inputSchema.imageSlots, { ...newSlot }] });
    setNewSlot(defaultImageSlot());
    setNewSlotError(null);
  }

  async function uploadCover(file: File) {
    if (!draft) return;
    const ext = /\.(jpe?g|png|webp)$/i.exec(file.name)?.[0]?.toLowerCase();
    const fallback = file.type === 'image/png' ? '.png' : file.type === 'image/webp' ? '.webp' : '.jpg';
    const name = `cover${ext ?? fallback}`;
    setCoverUploading(true);
    setSaveError(null);
    try {
      await api.admin.uploadFile(`${slug}/${name}`, file, name);
      setCoverUrl(adminFileUrl(`${slug}/${name}`));
      update({ cover: name });
      toast.show('Đã tải ảnh bìa. Bấm Lưu để áp dụng.', 'success');
    } catch (err) {
      setSaveError(errorMessage(err));
    } finally {
      setCoverUploading(false);
    }
  }

  /** Sample video shown on the customer gallery (hover + modal). Same upload endpoint as the cover. */
  async function uploadPreview(file: File) {
    if (!draft) return;
    const ext = /\.(mp4|webm)$/i.exec(file.name)?.[0]?.toLowerCase() ?? (file.type === 'video/webm' ? '.webm' : '.mp4');
    const name = `preview${ext}`;
    setPreviewUploading(true);
    setSaveError(null);
    try {
      await api.admin.uploadFile(`${slug}/${name}`, file, name);
      // cache-bust: same file name, new bytes
      setPreviewUrl(`${adminFileUrl(`${slug}/${name}`)}&t=${Date.now()}`);
      update({ preview: name });
      toast.show('Đã tải video xem trước. Bấm Lưu để áp dụng.', 'success');
    } catch (err) {
      setSaveError(errorMessage(err));
    } finally {
      setPreviewUploading(false);
    }
  }

  async function save() {
    if (!draft || savingRef.current) return;
    const found = validateTemplateDraft(draft, videoModels);
    if (found.length > 0) {
      setIssues(issueMap(found));
      setSaveError('Còn lỗi cần sửa trước khi lưu.');
      setTab('content');
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setSaveError(null);
    setIssues({});
    const templateJson = toTemplateJson(draft);
    try {
      // The api validates template.json before writing: a 422 leaves the file untouched.
      await api.admin.writeFile(`${slug}/template.json`, templateJson);
      if (!saved || instructions !== saved.instructions) {
        await api.admin.writeFile(`${slug}/${draft.instructionsFile}`, instructions);
      }
      setSaved({ templateJson, instructions });
      toast.show('Đã lưu thay đổi.', 'success');
      setVersions([]);
    } catch (err) {
      if (isApiError(err) && err.code === 'TEMPLATE_INVALID') {
        setIssues(issueMap(issuesFromServerErrors(err.errors ?? [])));
        setSaveError('Mẫu chưa hợp lệ nên chưa được lưu. Sửa các mục báo đỏ.');
        setTab('content');
      } else {
        setSaveError(errorMessage(err));
      }
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  async function loadVersions() {
    setVersionsLoading(true);
    setVersionsError(null);
    const instructionsPath = `${slug}/${draft?.instructionsFile ?? 'instructions.md'}`;
    try {
      const [json, md] = await Promise.all([
        api.admin.fileHistory(`${slug}/template.json`),
        api.admin.fileHistory(instructionsPath),
      ]);
      const entries: HistoryEntry[] = [
        ...json.versions.map((v) => ({ ...v, path: `${slug}/template.json` })),
        ...md.versions.map((v) => ({ ...v, path: instructionsPath })),
      ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      setVersions(entries);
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
      toast.show('Đã khôi phục bản cũ. Đang tải lại…', 'success');
      setAttempt((n) => n + 1);
      setTab('content');
    } catch (err) {
      setVersionsError(errorMessage(err));
    } finally {
      setRestoring(false);
    }
  }

  if (loadError) {
    return (
      <StatusView
        tone="error"
        title="Không mở được mẫu này"
        detail={loadError}
        actions={<Button onClick={() => setAttempt((n) => n + 1)}>Thử lại</Button>}
      />
    );
  }

  if (!draft) {
    return <StatusView tone="running" title="Đang mở mẫu…" />;
  }

  const selectedModel = findVideoModel(videoModels, draft.video.provider, draft.video.model);
  const durationChoices = durationOptions(selectedModel);
  const aspectChoices = selectedModel?.aspectRatios ?? [];
  // Resolution is only offered when the model declares a list (the agent never picks it).
  const resolutionChoices = selectedModel?.output.resolutions ?? [];
  const issueFor = (path: string): string | undefined => issues[path];
  const pendingIssues = loaded ? validateTemplateDraft(draft, videoModels).length : 0;

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <Link
            href="/templates"
            onClick={guardNavigation}
            className="text-small text-muted transition hover:text-text"
          >
            ← Mẫu video
          </Link>
          <h1 className="mt-1 text-page-title font-extrabold text-text">{draft.name || slug}</h1>
          <p className="font-mono text-small text-muted">{draft.slug}</p>
        </div>
        <div className="flex items-center gap-2">
          {dirty && <Chip tone="primary">Chưa lưu</Chip>}
          <Button variant="primary" loading={saving} disabled={!dirty} onClick={() => void save()}>
            Lưu
          </Button>
        </div>
      </header>

      {saveError && (
        <p
          role="alert"
          className="rounded-field border border-danger/40 bg-danger/10 px-4 py-3 text-body text-danger"
        >
          {saveError}
        </p>
      )}
      {!saveError && pendingIssues > 0 && (
        <p className="text-small text-muted">
          Mẫu còn {pendingIssues} lỗi — sửa ở tab Nội dung để lưu được.
        </p>
      )}

      <nav className="flex gap-2" aria-label="Phần sửa mẫu">
        {TABS.map((item) => (
          <Chip key={item.id} selected={tab === item.id} onClick={() => setTab(item.id)}>
            {item.label}
          </Chip>
        ))}
      </nav>

      {tab === 'content' && (
        <div className="space-y-5">
          <Card>
            <AdminSectionHeader title="Thông tin hiển thị" hint="Khách thấy ở trang chủ" />
            <div className="grid gap-4 sm:grid-cols-2">
              <AdminField
                label="Mã mẫu"
                htmlFor="t-slug"
                hint="Trùng tên thư mục — không đổi được sau khi tạo"
                error={issueFor('slug') ?? slugError(draft.slug) ?? undefined}
              >
                <AdminTextInput id="t-slug" value={draft.slug} disabled onChange={() => {}} />
              </AdminField>
              <AdminField label="Tên mẫu" htmlFor="t-name" error={issueFor('name')}>
                <AdminTextInput
                  id="t-name"
                  value={draft.name}
                  maxLength={80}
                  onChange={(name) => update({ name })}
                />
              </AdminField>
              <AdminField
                label="Mô tả"
                htmlFor="t-desc"
                hint="Tối đa 300 ký tự"
                error={issueFor('description')}
                className="sm:col-span-2"
              >
                <AdminTextarea
                  id="t-desc"
                  rows={2}
                  maxLength={300}
                  value={draft.description}
                  onChange={(description) => update({ description })}
                />
              </AdminField>
              <AdminField label="Thứ tự hiển thị" htmlFor="t-order" hint="Số nhỏ hiện trước">
                <AdminTextInput
                  id="t-order"
                  type="number"
                  inputMode="numeric"
                  value={String(draft.order)}
                  onChange={(value) => update({ order: Number(value) || 0 })}
                />
              </AdminField>
              <div className="flex items-end">
                <AdminCheckbox
                  label="Hiện trên trang chủ"
                  checked={draft.enabled}
                  onChange={(enabled) => update({ enabled })}
                />
              </div>
            </div>
          </Card>

          <Card>
            <AdminSectionHeader title="Thông tin khách điền" hint="Các ô hiện trong màn tạo video" />
            <div className="space-y-7">
              <section aria-label="Ô chữ">
                <h3 className="mb-2 text-body font-semibold text-text">Ô chữ</h3>
                {draft.inputSchema.textFields.length === 0 ? (
                  <p className="text-small text-muted">Chưa có ô chữ.</p>
                ) : (
                  <ul className="space-y-3">
                    {draft.inputSchema.textFields.map((field, index) => {
                      const path = `inputSchema.textFields.${index}`;
                      return (
                        <li
                          key={`${field.key}-${index}`}
                          className="rounded-field border border-border bg-surface-2 p-3"
                        >
                          <div className="grid gap-3 sm:grid-cols-2">
                            <AdminField label="Mã mục" htmlFor={`tf-key-${index}`} error={issueFor(`${path}.key`)}>
                              <AdminTextInput
                                id={`tf-key-${index}`}
                                value={field.key}
                                maxLength={40}
                                onChange={(key) => patchTextField(index, { key })}
                              />
                            </AdminField>
                            <AdminField label="Nhãn khách thấy" htmlFor={`tf-label-${index}`} error={issueFor(`${path}.label`)}>
                              <AdminTextInput
                                id={`tf-label-${index}`}
                                value={field.label}
                                maxLength={80}
                                onChange={(label) => patchTextField(index, { label })}
                              />
                            </AdminField>
                            <AdminField label="Gợi ý trong ô" htmlFor={`tf-ph-${index}`} error={issueFor(`${path}.placeholder`)}>
                              <AdminTextInput
                                id={`tf-ph-${index}`}
                                value={field.placeholder ?? ''}
                                maxLength={120}
                                onChange={(placeholder) => patchTextField(index, { placeholder: placeholder || undefined })}
                              />
                            </AdminField>
                            <AdminField label="Độ dài tối đa" htmlFor={`tf-max-${index}`} error={issueFor(`${path}.maxLength`)}>
                              <AdminTextInput
                                id={`tf-max-${index}`}
                                type="number"
                                inputMode="numeric"
                                value={String(field.maxLength)}
                                onChange={(value) => patchTextField(index, { maxLength: Number(value) || 0 })}
                              />
                            </AdminField>
                          </div>
                          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-4">
                              <AdminCheckbox
                                label="Bắt buộc"
                                checked={field.required}
                                onChange={(required) => patchTextField(index, { required })}
                              />
                              <AdminCheckbox
                                label="Nhiều dòng"
                                checked={field.multiline}
                                onChange={(multiline) => patchTextField(index, { multiline })}
                              />
                            </div>
                            <Button
                              variant="ghost"
                              onClick={() =>
                                updateInputSchema({
                                  textFields: draft.inputSchema.textFields.filter((_, i) => i !== index),
                                })
                              }
                            >
                              Xoá ô
                            </Button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {issueFor('inputSchema.textFields') && (
                  <p role="alert" className="mt-2 text-small text-danger">
                    {issueFor('inputSchema.textFields')}
                  </p>
                )}
                <div className="mt-3 rounded-field border border-dashed border-border p-3">
                  <p className="mb-2 text-small font-medium text-muted">Thêm ô chữ</p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <AdminTextInput
                      aria-label="Mã mục mới"
                      placeholder="Mã mục (vd: storeName)"
                      value={newField.key}
                      maxLength={40}
                      onChange={(key) => {
                        setNewField((prev) => ({ ...prev, key }));
                        setNewFieldError(null);
                      }}
                    />
                    <AdminTextInput
                      aria-label="Nhãn mới"
                      placeholder="Nhãn khách thấy"
                      value={newField.label}
                      maxLength={80}
                      onChange={(label) => {
                        setNewField((prev) => ({ ...prev, label }));
                        setNewFieldError(null);
                      }}
                    />
                  </div>
                  {newFieldError && (
                    <p role="alert" className="mt-1 text-small text-danger">
                      {newFieldError}
                    </p>
                  )}
                  <div className="mt-2 flex justify-end">
                    <Button onClick={addTextField}>Thêm ô chữ</Button>
                  </div>
                </div>
              </section>

              <section aria-label="Ô ảnh">
                <h3 className="mb-2 text-body font-semibold text-text">Ô ảnh</h3>
                {draft.inputSchema.imageSlots.length === 0 ? (
                  <p className="text-small text-danger">Cần ít nhất 1 ô ảnh.</p>
                ) : (
                  <ul className="space-y-3">
                    {draft.inputSchema.imageSlots.map((slot, index) => {
                      const path = `inputSchema.imageSlots.${index}`;
                      return (
                        <li
                          key={`${slot.key}-${index}`}
                          className="rounded-field border border-border bg-surface-2 p-3"
                        >
                          <div className="grid gap-3 sm:grid-cols-2">
                            <AdminField label="Mã mục" htmlFor={`is-key-${index}`} error={issueFor(`${path}.key`)}>
                              <AdminTextInput
                                id={`is-key-${index}`}
                                value={slot.key}
                                maxLength={40}
                                onChange={(key) => patchImageSlot(index, { key })}
                              />
                            </AdminField>
                            <AdminField label="Nhãn khách thấy" htmlFor={`is-label-${index}`} error={issueFor(`${path}.label`)}>
                              <AdminTextInput
                                id={`is-label-${index}`}
                                value={slot.label}
                                maxLength={80}
                                onChange={(label) => patchImageSlot(index, { label })}
                              />
                            </AdminField>
                            <AdminField
                              label="Gợi ý"
                              htmlFor={`is-hint-${index}`}
                              hint="VD: Chụp rõ mặt trước hộp"
                              error={issueFor(`${path}.hint`)}
                              className="sm:col-span-2"
                            >
                              <AdminTextInput
                                id={`is-hint-${index}`}
                                value={slot.hint ?? ''}
                                maxLength={200}
                                onChange={(hint) => patchImageSlot(index, { hint: hint || undefined })}
                              />
                            </AdminField>
                            <AdminField label="Số ảnh tối thiểu" htmlFor={`is-min-${index}`} error={issueFor(`${path}.min`)}>
                              <AdminTextInput
                                id={`is-min-${index}`}
                                type="number"
                                inputMode="numeric"
                                value={String(slot.min)}
                                onChange={(value) => patchImageSlot(index, { min: Number(value) || 0 })}
                              />
                            </AdminField>
                            <AdminField label="Số ảnh tối đa" htmlFor={`is-max-${index}`} error={issueFor(`${path}.max`)}>
                              <AdminTextInput
                                id={`is-max-${index}`}
                                type="number"
                                inputMode="numeric"
                                value={String(slot.max)}
                                onChange={(value) => patchImageSlot(index, { max: Number(value) || 0 })}
                              />
                            </AdminField>
                          </div>
                          <div className="mt-2 flex justify-end">
                            <Button
                              variant="ghost"
                              onClick={() =>
                                updateInputSchema({
                                  imageSlots: draft.inputSchema.imageSlots.filter((_, i) => i !== index),
                                })
                              }
                            >
                              Xoá ô ảnh
                            </Button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {issueFor('inputSchema.imageSlots') && (
                  <p role="alert" className="mt-2 text-small text-danger">
                    {issueFor('inputSchema.imageSlots')}
                  </p>
                )}
                <div className="mt-3 rounded-field border border-dashed border-border p-3">
                  <p className="mb-2 text-small font-medium text-muted">Thêm ô ảnh</p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <AdminTextInput
                      aria-label="Mã ô ảnh mới"
                      placeholder="Mã mục (vd: product)"
                      value={newSlot.key}
                      maxLength={40}
                      onChange={(key) => {
                        setNewSlot((prev) => ({ ...prev, key }));
                        setNewSlotError(null);
                      }}
                    />
                    <AdminTextInput
                      aria-label="Nhãn ô ảnh mới"
                      placeholder="Nhãn khách thấy"
                      value={newSlot.label}
                      maxLength={80}
                      onChange={(label) => {
                        setNewSlot((prev) => ({ ...prev, label }));
                        setNewSlotError(null);
                      }}
                    />
                  </div>
                  {newSlotError && (
                    <p role="alert" className="mt-1 text-small text-danger">
                      {newSlotError}
                    </p>
                  )}
                  <div className="mt-2 flex justify-end">
                    <Button onClick={addImageSlot}>Thêm ô ảnh</Button>
                  </div>
                </div>
              </section>
            </div>
          </Card>

          <Card>
            <AdminSectionHeader title="Model video" hint="Mỗi video gọi model đúng 1 lần" />
            <div className="grid gap-4 sm:grid-cols-2">
              <AdminField label="Model video" htmlFor="v-model" error={issueFor('video.model')}>
                <AdminSelect
                  id="v-model"
                  value={selectedModel ? `${draft.video.provider}|${draft.video.model}` : ''}
                  placeholder="Chọn model"
                  options={videoModels.map((m) => ({
                    value: `${m.provider}|${m.model}`,
                    label: `${m.label}${m.available ? (m.configured ? '' : ' (chưa cấu hình key)') : ' (chưa khả dụng)'}`,
                  }))}
                  onChange={(value) => {
                    const [provider, model] = value.split('|');
                    if (!provider || !model) return;
                    const info = findVideoModel(
                      videoModels,
                      provider as Template['video']['provider'],
                      model,
                    );
                    const durations = durationOptions(info);
                    const durationSec = durations.includes(draft.video.params.durationSec)
                      ? draft.video.params.durationSec
                      : (durations[0] ?? draft.video.params.durationSec);
                    const aspectRatio =
                      info && info.aspectRatios.includes(draft.video.params.aspectRatio)
                        ? draft.video.params.aspectRatio
                        : (info?.aspectRatios[0] ?? draft.video.params.aspectRatio);
                    const resolution =
                      draft.video.resolution && info?.output.resolutions?.includes(draft.video.resolution)
                        ? draft.video.resolution
                        : undefined;
                    update({
                      video: {
                        provider: provider as Template['video']['provider'],
                        model,
                        params: { durationSec, aspectRatio },
                        ...(resolution ? { resolution } : {}),
                      },
                    });
                  }}
                />
              </AdminField>
              <AdminField
                label="Thời lượng"
                htmlFor="v-duration"
                hint={selectedModel ? `Model cho phép: ${durationHint(selectedModel)}` : undefined}
                error={issueFor('video.params.durationSec')}
              >
                <AdminSelect
                  id="v-duration"
                  value={String(draft.video.params.durationSec)}
                  options={
                    durationChoices.length > 0
                      ? durationChoices.map((d) => ({ value: String(d), label: `${d} giây` }))
                      : [{ value: String(draft.video.params.durationSec), label: `${draft.video.params.durationSec} giây` }]
                  }
                  onChange={(value) =>
                    update({
                      video: {
                        ...draft.video,
                        params: { ...draft.video.params, durationSec: Number(value) },
                      },
                    })
                  }
                />
              </AdminField>
              <AdminField label="Tỉ lệ khung" htmlFor="v-aspect" error={issueFor('video.params.aspectRatio')}>
                <AdminSelect
                  id="v-aspect"
                  value={draft.video.params.aspectRatio}
                  options={
                    aspectChoices.length > 0
                      ? aspectChoices.map((a) => ({ value: a, label: a }))
                      : [{ value: draft.video.params.aspectRatio, label: draft.video.params.aspectRatio }]
                  }
                  onChange={(value) =>
                    update({
                      video: {
                        ...draft.video,
                        params: {
                          ...draft.video.params,
                          aspectRatio: value as Template['video']['params']['aspectRatio'],
                        },
                      },
                    })
                  }
                />
              </AdminField>
              {resolutionChoices.length > 0 && (
                <AdminField
                  label="Độ phân giải"
                  htmlFor="v-resolution"
                  hint="Ảnh hưởng giá credit"
                  error={issueFor('video.resolution')}
                >
                  <AdminSelect
                    id="v-resolution"
                    value={draft.video.resolution ?? ''}
                    options={[
                      { value: '', label: 'Mặc định của model' },
                      ...resolutionChoices.map((r) => ({ value: r, label: r })),
                    ]}
                    onChange={(value) => {
                      const { resolution: _drop, ...video } = draft.video;
                      update({ video: value ? { ...video, resolution: value } : video });
                    }}
                  />
                </AdminField>
              )}
              <AdminField
                label="Model viết prompt"
                htmlFor="v-agent"
                hint="Mặc định = model chung trong config/agent.json"
              >
                <AdminSelect
                  id="v-agent"
                  value={draft.agent.model ?? DEFAULT_AGENT}
                  options={[
                    { value: DEFAULT_AGENT, label: 'Mặc định' },
                    ...llmModels.map((m) => ({
                      value: m.id,
                      label: m.ownedBy ? `${m.id} · ${m.ownedBy}` : m.id,
                    })),
                  ]}
                  onChange={(value) =>
                    update({ agent: { model: value === DEFAULT_AGENT ? null : value } })
                  }
                />
              </AdminField>
            </div>
          </Card>

          <Card>
            <AdminSectionHeader
              title="Skill & rule áp dụng"
              hint="Tên skill trong .claude/skills, tên file trong rules/ — cách nhau bằng dấu phẩy"
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <AdminField label="Skills" htmlFor="t-skills">
                <AdminTextInput
                  id="t-skills"
                  value={skillsText}
                  placeholder="vd: video-prompt-writing"
                  onChange={(value) => {
                    setSkillsText(value);
                    update({ skills: parseList(value) });
                  }}
                />
              </AdminField>
              <AdminField label="Rules" htmlFor="t-rules">
                <AdminTextInput
                  id="t-rules"
                  value={rulesText}
                  placeholder="vd: abbott-content.md"
                  onChange={(value) => {
                    setRulesText(value);
                    update({ rules: parseList(value) });
                  }}
                />
              </AdminField>
            </div>
          </Card>
        </div>
      )}

      {tab === 'instructions' && (
        <div className="space-y-5">
          <Card>
            <AdminSectionHeader title="Ảnh bìa" hint="Hiện ở trang chủ (JPG, PNG hoặc WEBP)" />
            <div className="flex items-center gap-4">
              <div className="h-32 w-20 overflow-hidden rounded-field border border-border bg-surface-2">
                {coverUrl ? (
                  <img src={coverUrl} alt="" className="size-full object-cover" />
                ) : (
                  <div className="flex size-full items-center justify-center text-small text-muted">
                    Chưa có
                  </div>
                )}
              </div>
              <label className="inline-flex min-h-11 cursor-pointer items-center rounded-full border border-border bg-surface-2 px-5 text-body font-semibold text-text transition hover:bg-border/60">
                {coverUploading ? 'Đang tải…' : 'Chọn ảnh'}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  disabled={coverUploading}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = '';
                    if (file) void uploadCover(file);
                  }}
                />
              </label>
            </div>
          </Card>

          <Card>
            <AdminSectionHeader
              title="Video xem trước"
              hint="Phát khi khách rê chuột vào mẫu (MP4 hoặc WEBM, tối đa 50 MB)"
            />
            <div className="flex items-center gap-4">
              <div className="h-32 w-20 overflow-hidden rounded-field border border-border bg-surface-2">
                {previewUrl ? (
                  <video src={previewUrl} muted loop playsInline controls className="size-full object-cover" />
                ) : (
                  <div className="flex size-full items-center justify-center text-small text-muted">
                    Chưa có
                  </div>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex min-h-11 cursor-pointer items-center rounded-full border border-border bg-surface-2 px-5 text-body font-semibold text-text transition hover:bg-border/60">
                  {previewUploading ? 'Đang tải…' : 'Chọn video'}
                  <input
                    type="file"
                    accept="video/mp4,video/webm"
                    className="sr-only"
                    disabled={previewUploading}
                    aria-label="Chọn video xem trước"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      event.target.value = '';
                      if (file) void uploadPreview(file);
                    }}
                  />
                </label>
                {draft.preview && (
                  <Button
                    onClick={() => {
                      update({ preview: undefined });
                      setPreviewUrl(null);
                    }}
                  >
                    Bỏ video
                  </Button>
                )}
              </div>
            </div>
          </Card>

          <Card>
            <AdminSectionHeader
              title="Hướng dẫn viết prompt"
              hint={draft.instructionsFile}
              action={<span className="text-small text-muted">{instructions.length} ký tự</span>}
            />
            <AdminTextarea
              aria-label="Nội dung file hướng dẫn"
              mono
              rows={24}
              value={instructions}
              onChange={setInstructions}
            />
            <p className="mt-2 text-small text-muted">
              Agent đọc file này khi viết prompt. Sửa xong bấm Lưu ở trên.
            </p>
          </Card>
        </div>
      )}

      {tab === 'versions' && (
        <FileHistoryPanel
          title="Lịch sử phiên bản"
          hint="Bản sao được tạo mỗi lần lưu (template.json + hướng dẫn)."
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
  );
}
