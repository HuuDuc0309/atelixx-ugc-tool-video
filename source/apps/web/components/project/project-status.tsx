'use client';

// Post-submit views: the customer's own input as a chat bubble, running status, completed
// video, failed message. Customer-facing Vietnamese only — no step logs, no technical info.
import { Check, RefreshCcw, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { StatusView } from '@/components/ui/status-view';
import { VideoPlayer } from '@/components/ui/video-player';
import type { ProjectEventsState } from '@/lib/project-events';
import type { ProjectInput } from './project-input';

/** Friendly fallback lines while the first `status` event has not arrived. */
export function runningTitle(state: ProjectEventsState): string {
  if (state.statusMessage) return state.statusMessage;
  switch (state.step) {
    case 'prompt':
      return 'Đang viết kịch bản hình ảnh…';
    case 'video':
      return 'Đang tạo video…';
    default:
      return 'Đang đọc thông tin của bạn…';
  }
}

/** What the customer submitted, shown back as their chat bubble (texts + thumbnails). */
export function SummaryBubble({ input }: { input: ProjectInput }) {
  const texts = [...Object.values(input.inputValues), input.note].filter((t) => t.trim() !== '');
  if (texts.length === 0 && input.images.length === 0) return null;
  return (
    <div className="flex flex-col items-end gap-1.5">
      {texts.map((text, index) => (
        <p
          key={index}
          className="max-w-[85%] break-words rounded-2xl rounded-br-sm bg-primary-soft px-4 py-2.5 text-body text-text"
        >
          {text}
        </p>
      ))}
      {input.images.length > 0 && (
        <div className="flex max-w-[85%] flex-wrap justify-end gap-1.5">
          {input.images.map((image) => (
            <img
              key={image.id}
              src={image.url}
              alt="Ảnh bạn đã gửi"
              className="size-16 rounded-field border border-border object-cover"
              draggable={false}
              loading="lazy"
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function ProjectRunning({ state, input }: { state: ProjectEventsState; input: ProjectInput }) {
  return (
    <div className="flex animate-fade-in flex-col gap-5">
      <SummaryBubble input={input} />
      <StatusView
        tone="running"
        title={runningTitle(state)}
        detail="Thường mất 2–5 phút. Bạn có thể đóng trang, quay lại vẫn thấy tiến trình."
        className="rounded-card border border-border bg-surface shadow-card"
      />
    </div>
  );
}

/** Agent reply + the vertical video + the only two actions left (download is in the player). */
export function ProjectCompleted({
  videoUrl,
  agentMessage,
  onNewProject,
}: {
  videoUrl: string;
  agentMessage: string | null;
  onNewProject(): void;
}) {
  return (
    <div className="flex animate-fade-in flex-col items-center gap-5">
      <div className="flex w-full max-w-[380px] items-start gap-2.5">
        <span
          className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary-ink"
          aria-hidden
        >
          <Sparkles className="size-4" strokeWidth={2} />
        </span>
        <p className="min-w-0 break-words rounded-2xl rounded-tl-sm bg-surface-2 px-4 py-2.5 text-body text-text">
          {agentMessage ?? 'Video của bạn đã sẵn sàng.'}
        </p>
      </div>

      <VideoPlayer src={videoUrl} className="w-full max-w-[380px]" />

      <Button
        variant="primary"
        size="lg"
        fullWidth
        className="max-w-[380px]"
        onClick={onNewProject}
        icon={<RefreshCcw className="size-5" aria-hidden />}
      >
        Làm video mới
      </Button>
      <p className="flex max-w-[380px] items-start gap-1.5 text-pretty text-small text-muted">
        <Check className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
        <span>Đã tạo xong — muốn video khác thì làm video mới.</span>
      </p>
    </div>
  );
}

export function ProjectFailed({ message, onNewProject }: { message: string; onNewProject(): void }) {
  return (
    <StatusView
      tone="error"
      title="Chưa tạo được video"
      detail={message}
      className="rounded-card border border-border bg-surface shadow-card"
      actions={
        <Button
          variant="primary"
          size="lg"
          onClick={onNewProject}
          icon={<RefreshCcw className="size-5" aria-hidden />}
        >
          Làm video mới
        </Button>
      }
    />
  );
}
