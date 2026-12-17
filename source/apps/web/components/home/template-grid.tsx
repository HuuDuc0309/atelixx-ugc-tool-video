// Template grid for the home screen (contracts/13 §2): 9:16 cards, cover + name, one click = new
// project. There is no other way to start a project — the card is the only entry point.
'use client';

import type { PublicTemplateDto } from '@ugc/core';
import { TemplateCard } from '@/components/ui/template-card';

export type TemplateGridProps = {
  templates: PublicTemplateDto[];
  /** Slug of the template whose project is being created (all cards disabled meanwhile). */
  pendingSlug?: string | null;
  onSelect(slug: string): void;
};

export function TemplateGrid({ templates, pendingSlug = null, onSelect }: TemplateGridProps) {
  return (
    <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
      {templates.map((template) => (
        <li key={template.slug}>
          <TemplateCard
            template={template}
            disabled={pendingSlug !== null}
            onSelect={() => onSelect(template.slug)}
            className="w-full [&_h3]:text-card-title [&_h3]:font-bold"
          />
          {template.description && (
            <p className="mt-1 truncate text-small text-muted">{template.description}</p>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Placeholder cards while `GET /api/templates` is in flight — no text, just the grid shape. */
export function TemplateGridSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div aria-hidden className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="animate-pulse">
          <div className="aspect-[9/16] rounded-card bg-surface" />
          <div className="mt-3 h-5 w-2/3 rounded-full bg-surface" />
        </div>
      ))}
    </div>
  );
}
