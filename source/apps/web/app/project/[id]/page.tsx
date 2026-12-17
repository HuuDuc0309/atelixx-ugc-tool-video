// Project screen placeholder — the real screen is built by T-042 (form + status + video).
export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <div className="mx-auto flex w-full max-w-narrow flex-col items-center gap-3 py-16 text-center">
      <h1 className="text-card-title font-bold text-text">Dự án {id}</h1>
      <p className="text-body text-muted">Màn tạo video đang được xây dựng (T-042).</p>
    </div>
  );
}
