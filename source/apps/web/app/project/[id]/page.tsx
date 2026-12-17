'use client';

// Project screen (T-042): draft form → submit → SSE status → video / error.
// The snapshot from GET /api/projects/:id seeds the screen (reload mid-run keeps the progress
// and the submitted input); the stream resumes with ?after=<lastEventSeq>.
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ChevronLeft } from 'lucide-react';
import type { GetProjectRes } from '@ugc/core';
import { StatusView } from '@/components/ui/status-view';
import { ProjectForm } from '@/components/project/project-form';
import {
  emptyProjectInput,
  inputFromSnapshot,
  sanitizeInput,
  type ProjectInput,
} from '@/components/project/project-input';
import { ProjectCompleted, ProjectFailed, ProjectRunning } from '@/components/project/project-status';
import { api, mediaUrl } from '@/lib/api';
import { errorMessage, isApiError } from '@/lib/api-error';
import { useProjectEvents } from '@/lib/use-project-events';

/** Blob URLs for picked files, revoked when the page unmounts. */
function usePickedImageUrls() {
  const urls = useRef<Set<string>>(new Set());
  useEffect(
    () => () => {
      for (const url of urls.current) URL.revokeObjectURL(url);
      urls.current.clear();
    },
    [],
  );
  return (file: File) => {
    const url = URL.createObjectURL(file);
    urls.current.add(url);
    return url;
  };
}

function ProjectScreen({ snapshot }: { snapshot: GetProjectRes }) {
  const router = useRouter();
  const { state, loading, loadError, reload, markSubmitted } = useProjectEvents(
    snapshot.project.id,
    snapshot,
  );
  const imageUrl = usePickedImageUrls();

  const [input, setInput] = useState<ProjectInput>(() =>
    snapshot.project.status === 'draft' ? emptyProjectInput : inputFromSnapshot(snapshot),
  );
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const newProject = () => router.push('/');

  async function submit() {
    const clean = sanitizeInput(input, snapshot);
    setSubmitting(true);
    setSubmitError(null);
    try {
      const { runId } = await api.submitProject(snapshot.project.id, {
        inputValues: clean.inputValues,
        note: clean.note,
        images: clean.images.flatMap((image) =>
          image.file ? [{ slot: image.slot, file: image.file }] : [],
        ),
      });
      setInput(clean);
      markSubmitted(runId);
    } catch (err) {
      setSubmitError(errorMessage(err));
      // 409: another tab already submitted → pick up the real state instead of retrying.
      if (isApiError(err) && err.code === 'PROJECT_LOCKED') reload();
    } finally {
      setSubmitting(false);
    }
  }

  if (loadError) {
    return (
      <StatusView
        tone="error"
        title="Không mở được video này"
        detail={loadError}
        actions={<button type="button" className="text-body font-semibold text-primary" onClick={reload}>
          Thử lại
        </button>}
      />
    );
  }
  if (loading) return <StatusView tone="running" title="Đang mở…" />;

  const { phase, locked, video, error, assistantMessages } = state;
  const videoUrl = mediaUrl(video?.videoUrl);

  if (phase === 'video' && videoUrl) {
    return (
      <ProjectCompleted
        videoUrl={videoUrl}
        agentMessage={assistantMessages[assistantMessages.length - 1] ?? null}
        onNewProject={newProject}
      />
    );
  }
  if (phase === 'error') {
    return <ProjectFailed message={error?.message ?? 'Chưa tạo được video. Thử lại sau.'} onNewProject={newProject} />;
  }
  if (locked || phase === 'running') {
    // `input` holds the submitted content: initialized from the snapshot on reload, replaced
    // by the cleaned values right after a successful submit.
    return <ProjectRunning state={state} input={input} />;
  }

  return (
    <ProjectForm
      snapshot={snapshot}
      input={input}
      onChange={setInput}
      onSubmit={() => void submit()}
      busy={submitting}
      error={submitError}
      imageUrl={imageUrl}
    />
  );
}

export default function ProjectPage() {
  const params = useParams<{ id: string }>();
  const projectId = params.id;
  const [snapshot, setSnapshot] = useState<GetProjectRes | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!projectId) return;
    let cancelled = false;
    setError(null);
    api
      .getProject(projectId)
      .then((res) => {
        if (!cancelled) setSnapshot(res);
      })
      .catch((err) => {
        if (!cancelled) setError(errorMessage(err));
      });
    return () => {
      cancelled = true;
    };
  }, [projectId, attempt]);

  return (
    <div className="mx-auto flex w-full max-w-narrow flex-col gap-5">
      <Link
        href="/"
        className="inline-flex min-h-11 items-center gap-1 text-body text-muted transition hover:text-text"
      >
        <ChevronLeft className="size-4" aria-hidden />
        Chọn mẫu khác
      </Link>

      {error && (
        <StatusView
          tone="error"
          title="Không mở được video này"
          detail={error}
          actions={
            <button
              type="button"
              className="text-body font-semibold text-primary"
              onClick={() => setAttempt((n) => n + 1)}
            >
              Thử lại
            </button>
          }
        />
      )}

      {!error && !snapshot && <StatusView tone="running" title="Đang mở…" />}

      {snapshot && (
        <>
          <h1 className="text-page-title font-extrabold text-text">{snapshot.template.name}</h1>
          <ProjectScreen snapshot={snapshot} />
        </>
      )}
    </div>
  );
}
