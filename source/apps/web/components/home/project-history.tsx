// Compact project history: thumbnail rows, not a table. Status and dates use shared Vietnamese
// formatters. Template slugs are only lookup keys, never customer-facing text.
'use client';

import Link from 'next/link';
import { ChevronRight, Film } from 'lucide-react';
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
    <ul className="animate-fade-in space-y-2.5">
      {projects.map((project) => {
        const thumbnail = mediaUrl(project.thumbnailUrl);
        const templateName = templateNames.get(project.templateSlug);
        return (
          <li key={project.id}>
            {/* Phones: thumb | text, the status chip drops under the text. sm+: thumb | text | chip | arrow. */}
            <Link
              href={`/project/${encodeURIComponent(project.id)}`}
              className="group grid min-h-24 grid-cols-[3.5rem_minmax(0,1fr)] items-center gap-x-4 gap-y-1.5 rounded-card border border-border bg-surface p-3 transition hover:border-primary/40 hover:bg-surface-2 active:scale-[0.99] sm:grid-cols-[3.5rem_minmax(0,1fr)_auto_1rem]"
            >
              <div className="row-span-2 flex h-20 w-14 shrink-0 items-center justify-center overflow-hidden rounded-field bg-surface-2 text-muted sm:row-span-1">
                {thumbnail ? (
                  <img src={thumbnail} alt="" className="size-full object-cover" loading="lazy" decoding="async" />
                ) : (
                  <Film className="size-6" strokeWidth={1.75} aria-hidden />
                )}
              </div>
              <div className="min-w-0 self-end sm:self-center">
                <p className="truncate text-body font-semibold text-text">{project.title || 'Video của bạn'}</p>
                <p className="mt-0.5 truncate text-small text-muted">{templateName ?? 'Mẫu đã lưu'}</p>
                <time dateTime={project.createdAt} className="mt-0.5 block truncate text-small text-muted">
                  {formatDate(project.createdAt)}
                </time>
              </div>
              <Chip tone={statusTone[project.status]} className="self-start justify-self-start sm:self-center sm:justify-self-end">
                {projectStatusLabel(project.status)}
              </Chip>
              <ChevronRight
                className="hidden size-4 text-muted transition group-hover:translate-x-0.5 group-hover:text-text sm:block"
                aria-hidden
              />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function ProjectHistorySkeleton() {
  return (
    <div aria-hidden className="space-y-2.5">
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex items-center gap-4 rounded-card border border-border bg-surface p-3">
          <div className="skeleton h-20 w-14 rounded-field" />
          <div className="flex-1 space-y-2.5">
            <div className="skeleton h-4 w-1/2 rounded-full" />
            <div className="skeleton h-3 w-1/3 rounded-full" />
          </div>
        </div>
      ))}
    </div>
  );
}
