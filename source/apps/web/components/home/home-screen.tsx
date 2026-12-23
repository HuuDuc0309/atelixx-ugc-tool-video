'use client';

// Home = template gallery (contracts/13 §2). Click a card → modal with the sample video and the
// input the template asks for. `?mau=<slug>` opens a template directly (old drafts land here).
import { useCallback, useEffect, useState } from 'react';
import type { PublicTemplateDto } from '@ugc/core';
import { api } from '@/lib/api';
import { Clapperboard } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { StatusView } from '@/components/ui/status-view';
import { TemplateGrid, TemplateGridSkeleton } from './template-grid';
import { TemplateModal } from './template-modal';

/** Query param that opens a template modal on load. */
export const OPEN_TEMPLATE_PARAM = 'mau';

export function HomeScreen() {
  const [templates, setTemplates] = useState<PublicTemplateDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [activeSlug, setActiveSlug] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(false);
    api.listTemplates().then(
      (res) => {
        if (!active) return;
        setTemplates(res.templates);
        // Deep link (?mau=slug): open that template once, then drop the param from the URL.
        const wanted = new URLSearchParams(window.location.search).get(OPEN_TEMPLATE_PARAM);
        if (wanted !== null) {
          window.history.replaceState(null, '', window.location.pathname);
          if (res.templates.some((template) => template.slug === wanted)) setActiveSlug(wanted);
        }
      },
      () => { if (active) setError(true); },
    ).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [attempt]);

  const closeModal = useCallback(() => setActiveSlug(null), []);

  return (
    <section aria-labelledby="home-heading">
      <h1 id="home-heading" className="mb-5 text-balance text-page-title font-extrabold text-text sm:mb-7">
        Hôm nay tạo video gì?
      </h1>
      {loading ? (
        <div role="status" aria-label="Đang tải mẫu">
          <TemplateGridSkeleton />
        </div>
      ) : error ? (
        <div role="alert">
          <StatusView tone="error" title="Chưa tải được mẫu."
            actions={<Button onClick={() => setAttempt((n) => n + 1)}>Thử lại</Button>} />
        </div>
      ) : templates.length === 0 ? (
        <Card className="flex flex-col items-center gap-3 py-12 text-center text-muted">
          <Clapperboard className="size-10 text-primary" strokeWidth={1.5} aria-hidden />
          <p className="text-pretty">Chưa có mẫu video. Bạn quay lại sau nhé.</p>
        </Card>
      ) : (
        <TemplateGrid templates={templates} onSelect={setActiveSlug} />
      )}

      {activeSlug && (
        <TemplateModal
          templates={templates}
          slug={activeSlug}
          onClose={closeModal}
          onNavigate={setActiveSlug}
        />
      )}
    </section>
  );
}
