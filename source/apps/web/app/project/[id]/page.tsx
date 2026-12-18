'use client';

// Project screen: status / result only (T-910). The input form lives in the template modal on
// the home screen; a project that was never submitted (old draft) is sent back there.
// The snapshot from GET /api/projects/:id seeds the screen (reload mid-run keeps the progress
// and the submitted input); the stream resumes with ?after=<lastEventSeq>.
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ChevronLeft } from 'lucide-react';
import type { GetProjectRes } from '@ugc/core';
import { StatusView } from '@/components/ui/status-view';
import { inputFromSnapshot } from '@/components/project/project-input';
import { ProjectCompleted, ProjectFailed, ProjectRunning } from '@/components/project/project-status';
import { api, mediaUrl } from '@/lib/api';
import { errorMessage } from '@/lib/api-error';
import { useProjectEvents } from '@/lib/use-project-events';

function ProjectScreen({ snapshot }: { snapshot: GetProjectRes }) {
  const router = useRouter();
  const { state, loading, loadError, reload } = useProjectEvents(snapshot.project.id, snapshot);
  // What the customer submitted, shown back above the status (images come from the server).
  const input = useMemo(() => inputFromSnapshot(snapshot), [snapshot]);

  const newProject = () => router.push('/');
  const isDraft = !loading && !loadError && !state.locked && state.phase === 'idle';
  const templateSlug = snapshot.project.templateSlug;

  // Never submitted → open the template modal on the home screen instead of a form here.
  useEffect(() => {
    if (isDraft) router.replace(`/?mau=${encodeURIComponent(templateSlug)}`);
  }, [isDraft, router, templateSlug]);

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
  if (loading || isDraft) return <StatusView tone="running" title="Đang mở…" />;

  const { phase, video, error, assistantMessages } = state;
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
  return <ProjectRunning state={state} input={input} />;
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
