// Compact project history: thumbnail rows, not a table. Status and dates use shared Vietnamese
// formatters. Template slugs are only lookup keys, never customer-facing text.
'use client';

import Link from 'next/link';
import { Film } from 'lucide-react';
import type { ProjectStatus, ProjectSummaryDto, PublicTemplateDto } from '@ugc/core';
import { Chip, type ChipTone } from '@/components/ui/chip';
import { mediaUrl } from '@/lib/api';
import { formatDate, projectStatusLabel } from '@/lib/format';

const statusTone: Record<ProjectStatus, ChipTone> = {
  draft: 'neutral',
  running: 'primary',
  completed: 'success',
  failed: 'danger',
};

export type ProjectHistoryProps = {
  projects: ProjectSummaryDto[];
  templates: PublicTemplateDto[];
};

export function ProjectHistory({ projects, templates }: ProjectHistoryProps) {
  const templateNames = new Map(templates.map((t) => [t.slug, t.name]));

  return (
    <ul className="divide-y divide-border">
      {projects.map((project) => {
        const thumbnail = mediaUrl(project.thumbnailUrl);
        const templateName = templateNames.get(project.templateSlug);
        return (
          <li key={project.id}>
            <Link
              href={`/project/${encodeURIComponent(project.id)}`}
              className="flex min-h-24 items-center gap-4 rounded-field py-3 transition hover:bg-surface focus-visible:ring-2 focus-visible:ring-primary sm:px-3"
            >
              <div className="flex h-20 w-14 shrink-0 items-center justify-center overflow-hidden rounded-field bg-surface-2 text-muted">
                {thumbnail ? (
                  <img src={thumbnail} alt="" className="size-full object-cover" loading="lazy" />
                ) : (
                  <Film className="size-6" aria-hidden />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-body font-semibold text-text">{project.title || 'Video của bạn'}</p>
                <p className="mt-1 truncate text-small text-muted">{templateName ?? 'Mẫu đã lưu'}</p>
                <time dateTime={project.createdAt} className="mt-1 block text-small text-muted">
                  {formatDate(project.createdAt)}
                </time>
              </div>
              <Chip tone={statusTone[project.status]} className="shrink-0">
                {projectStatusLabel(project.status)}
              </Chip>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function ProjectHistorySkeleton() {
  return (
    <div aria-hidden className="space-y-3">
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex animate-pulse items-center gap-4 py-3 sm:px-3">
          <div className="h-20 w-14 rounded-field bg-surface" />
          <div className="flex-1 space-y-2">
            <div className="h-4 w-1/2 rounded-full bg-surface" />
            <div className="h-3 w-1/3 rounded-full bg-surface" />
          </div>
        </div>
      ))}
    </div>
  );
}
