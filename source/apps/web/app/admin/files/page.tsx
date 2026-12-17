'use client';

// /admin/files — work_space browser + text editor (T-043). `?path=` deep-links a file.
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { FileEditor } from '@/components/admin/file-editor';

function FilesScreen() {
  const params = useSearchParams();
  return <FileEditor initialPath={params.get('path') ?? undefined} />;
}

export default function AdminFilesPage() {
  return (
    <Suspense fallback={null}>
      <FilesScreen />
    </Suspense>
  );
}
