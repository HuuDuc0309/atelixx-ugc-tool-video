// Home placeholder — the real screen is built by T-041 (home grid + history).
// This exists only so the route is live while the scaffold lands.
export default function HomePage() {
  return (
    <div className="mx-auto flex w-full max-w-narrow flex-col items-center gap-3 py-16 text-center">
      <h1 className="text-page-title font-extrabold text-text">Hôm nay tạo video gì?</h1>
      <p className="text-body text-muted">Màn chọn mẫu đang được xây dựng (T-041).</p>
    </div>
  );
}
