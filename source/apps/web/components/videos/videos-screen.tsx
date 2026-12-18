'use client';

// "Video của tôi": the customer's history as small thumbnail rows (contracts/13 §2). Draft
// projects (a template opened but never submitted) are not shown — there is nothing to see.
import { useEffect, useState } from 'react';
import type { ProjectSummaryDto, PublicTemplateDto } from '@ugc/core';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { StatusView } from '@/components/ui/status-view';
import { ProjectHistory, ProjectHistorySkeleton } from '@/components/home/project-history';

const PAGE_SIZE = 20;

export function VideosScreen() {
  const [templates, setTemplates] = useState<PublicTemplateDto[]>([]);
  const [projects, setProjects] = useState<ProjectSummaryDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [request, setRequest] = useState<{ cursor: string | null; attempt: number }>({
    cursor: null,
    attempt: 0,
  });

  // Template names for the rows; a failure just falls back to a friendly label.
  useEffect(() => {
    let active = true;
    api.listTemplates().then(
      (res) => { if (active) setTemplates(res.templates); },
      () => undefined,
    );
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(false);
    api.listProjects({ limit: PAGE_SIZE, cursor: request.cursor }).then(
      (res) => {
        if (!active) return;
        setProjects((previous) => {
          if (!request.cursor) return res.projects;
          const ids = new Set(previous.map((project) => project.id));
          return [...previous, ...res.projects.filter((project) => !ids.has(project.id))];
        });
        setNextCursor(res.nextCursor);
      },
      () => { if (active) setError(true); },
    ).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [request]);

  const visible = projects.filter((project) => project.status !== 'draft');

  return (
    <section aria-labelledby="videos-heading" className="mx-auto w-full max-w-narrow">
      <h1 id="videos-heading" className="mb-6 text-page-title font-extrabold text-text">
        Video của tôi
      </h1>
      {visible.length > 0 && <ProjectHistory projects={visible} templates={templates} />}
      {loading && (
        <div role="status" aria-label="Đang tải video">
          {visible.length === 0 ? <ProjectHistorySkeleton /> : (
            <p className="py-4 text-center text-body text-muted">Đang tải thêm…</p>
          )}
        </div>
      )}
      {error && (
        <div role="alert">
          <StatusView tone="error" title="Chưa tải được video."
            actions={<Button onClick={() => setRequest((r) => ({ ...r, attempt: r.attempt + 1 }))}>Thử lại</Button>} />
        </div>
      )}
      {!loading && !error && visible.length === 0 && (
        <Card className="text-center text-muted">
          <p>Chưa có video. Chọn một mẫu để bắt đầu.</p>
        </Card>
      )}
      {!error && nextCursor && (
        <div className="mt-4 flex justify-center">
          <Button loading={loading} onClick={() => setRequest({ cursor: nextCursor, attempt: 0 })}>
            Xem thêm
          </Button>
        </div>
      )}
    </section>
  );
}
