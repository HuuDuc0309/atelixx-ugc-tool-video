'use client';

// /admin/templates/[slug] — structured template.json editor + instructions.md + versions (T-043).
import { useParams } from 'next/navigation';
import { StatusView } from '@/components/ui/status-view';
import { TemplateEditor } from '@/components/admin/template-editor';

export default function AdminTemplatePage() {
  const params = useParams<{ slug: string }>();
  if (!params.slug) return <StatusView tone="error" title="Không tìm thấy mẫu này." />;
  return <TemplateEditor slug={params.slug} />;
}
