'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { ProjectSummaryDto, PublicTemplateDto } from '@ugc/core';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { StatusView } from '@/components/ui/status-view';
import { TemplateGrid, TemplateGridSkeleton } from './template-grid';
import { ProjectHistory, ProjectHistorySkeleton } from './project-history';

const PAGE_SIZE = 20;

export function HomeScreen() {
  const router = useRouter();
  const [templates, setTemplates] = useState<PublicTemplateDto[]>([]);
  const [templatesLoading, setTemplatesLoading] = useState(true);
  const [templatesError, setTemplatesError] = useState(false);
  const [templateAttempt, setTemplateAttempt] = useState(0);
  const [projects, setProjects] = useState<ProjectSummaryDto[]>([]);
  const [projectsLoading, setProjectsLoading] = useState(true);
  const [projectsError, setProjectsError] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [pageRequest, setPageRequest] = useState<{ cursor: string | null; attempt: number }>({
    cursor: null,
    attempt: 0,
  });
  const [pendingSlug, setPendingSlug] = useState<string | null>(null);
  const [failedSlug, setFailedSlug] = useState<string | null>(null);
  // Synchronous lock prevents rapid selections from creating multiple projects.
  const creating = useRef(false);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    let active = true;
    setTemplatesLoading(true);
    setTemplatesError(false);
    api.listTemplates().then(
      (res) => { if (active) setTemplates(res.templates); },
      () => { if (active) setTemplatesError(true); },
    ).finally(() => { if (active) setTemplatesLoading(false); });
    return () => { active = false; };
  }, [templateAttempt]);

  useEffect(() => {
    let active = true;
    setProjectsLoading(true);
    setProjectsError(false);
    api.listProjects({ limit: PAGE_SIZE, cursor: pageRequest.cursor }).then(
      (res) => {
        if (!active) return;
        setProjects((previous) => {
          if (!pageRequest.cursor) return res.projects;
          const ids = new Set(previous.map((project) => project.id));
          return [...previous, ...res.projects.filter((project) => !ids.has(project.id))];
        });
        setNextCursor(res.nextCursor);
      },
      () => { if (active) setProjectsError(true); },
    ).finally(() => { if (active) setProjectsLoading(false); });
    return () => { active = false; };
  }, [pageRequest]);

  async function selectTemplate(slug: string) {
    if (creating.current || !templates.some((template) => template.slug === slug)) return;
    creating.current = true;
    setPendingSlug(slug);
    setFailedSlug(null);
    try {
      const { project } = await api.createProject(slug);
      if (mounted.current) router.push(`/project/${encodeURIComponent(project.id)}`);
      // Keep the lock until navigation unmounts this screen.
    } catch {
      creating.current = false;
      if (mounted.current) {
        setPendingSlug(null);
        setFailedSlug(slug);
      }
    }
  }

  return (
    <div className="space-y-12">
      <section aria-labelledby="home-heading">
        <header className="mb-6 space-y-2">
          <p className="text-body text-muted">Xin chào bạn</p>
          <h1 id="home-heading" className="text-page-title font-extrabold text-text">
            Hôm nay tạo video gì?
          </h1>
        </header>
        {templatesLoading ? (
          <div role="status" aria-label="Đang tải mẫu">
            <TemplateGridSkeleton />
          </div>
        ) : templatesError ? (
          <div role="alert">
            <StatusView tone="error" title="Chưa tải được mẫu."
              actions={<Button onClick={() => setTemplateAttempt((n) => n + 1)}>Thử lại</Button>} />
          </div>
        ) : templates.length === 0 ? (
          <Card className="text-center text-muted">
            <p>Chưa có mẫu video. Bạn quay lại sau nhé.</p>
          </Card>
        ) : (
          <TemplateGrid templates={templates} pendingSlug={pendingSlug} onSelect={selectTemplate} />
        )}
        {pendingSlug && (
          <div role="status">
            <StatusView tone="running" title="Đang mở mẫu…" className="py-6" />
          </div>
        )}
        {failedSlug && (
          <div role="alert">
            <StatusView tone="error" title="Chưa mở được mẫu."
              actions={<Button onClick={() => selectTemplate(failedSlug)}>Thử lại</Button>} />
          </div>
        )}
      </section>

      <section aria-labelledby="history-heading">
        <h2 id="history-heading" className="mb-4 text-card-title font-bold text-text">Video của bạn</h2>
        {projects.length > 0 && <ProjectHistory projects={projects} templates={templates} />}
        {projectsLoading && (
          <div role="status" aria-label="Đang tải video">
            {projects.length === 0 ? <ProjectHistorySkeleton /> : (
              <p className="py-4 text-center text-body text-muted">Đang tải thêm…</p>
            )}
          </div>
        )}
        {projectsError && (
          <div role="alert">
            <StatusView tone="error" title="Chưa tải được video."
              actions={<Button onClick={() => setPageRequest((request) => ({
                ...request, attempt: request.attempt + 1,
              }))}>Thử lại</Button>} />
          </div>
        )}
        {!projectsLoading && !projectsError && projects.length === 0 && (
          <Card className="text-center text-muted">
            <p>Chưa có video. Chọn một mẫu ở trên để bắt đầu.</p>
          </Card>
        )}
        {!projectsError && nextCursor && (
          <div className="mt-4 flex justify-center">
            <Button loading={projectsLoading} onClick={() => setPageRequest({ cursor: nextCursor, attempt: 0 })}>
              Xem thêm
            </Button>
          </div>
        )}
      </section>
    </div>
  );
}
