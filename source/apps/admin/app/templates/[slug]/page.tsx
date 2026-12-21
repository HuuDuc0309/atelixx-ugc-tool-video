'use client';

// /templates/[slug] — structured template.json editor + instructions.md + versions (T-043).
import { useParams, useRouter } from 'next/navigation';
import { StatusView } from '@/components/ui/status-view';
import { TemplateEditor } from '@/components/admin/template-editor';

export default function AdminTemplatePage() {
  const params = useParams<{ slug: string }>();
  const router = useRouter();
  if (!params.slug) return <StatusView tone="error" title="Không tìm thấy mẫu này." />;
  // After a delete the template no longer exists: back to the list.
  return <TemplateEditor slug={params.slug} onDeleted={() => router.push('/templates')} />;
}
