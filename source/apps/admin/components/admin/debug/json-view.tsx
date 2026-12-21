'use client';

// Lightweight JSON / text renderer for the debug console (T-913). Pretty-prints parsed JSON
// with token colours; long or multi-line string values keep their real line breaks so a master
// prompt inside `{"prompt": "..."}` stays readable. Not valid JSON on purpose — the copy
// button always copies the raw string. Unparseable (e.g. truncated) text is shown as-is.
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { parseJson } from './group-events';

const INDENT = '  ';

function isLongString(value: string): boolean {
  return value.includes('\n') || value.length > 100;
}

function renderValue(value: unknown, level: number): ReactNode {
  if (value === null) return <span className="text-primary">null</span>;
  if (typeof value === 'string') {
    return (
      <span className="text-success">
        {isLongString(value) ? `"\n${value}\n"` : JSON.stringify(value)}
      </span>
    );
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return <span className="text-primary">{String(value)}</span>;
  }
  const pad = INDENT.repeat(level + 1);
  const closePad = INDENT.repeat(level);
  if (Array.isArray(value)) {
    if (value.length === 0) return <span className="text-muted">[]</span>;
    return (
      <>
        <span className="text-muted">{'[\n'}</span>
        {value.map((item, i) => (
          <span key={i}>
            {pad}
            {renderValue(item, level + 1)}
            {i < value.length - 1 ? <span className="text-muted">,</span> : null}
            {'\n'}
          </span>
        ))}
        <span className="text-muted">{`${closePad}]`}</span>
      </>
    );
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>);
    if (entries.length === 0) return <span className="text-muted">{'{}'}</span>;
    return (
      <>
        <span className="text-muted">{'{\n'}</span>
        {entries.map(([key, item], i) => (
          <span key={key}>
            {pad}
            <span className="text-text">{JSON.stringify(key)}</span>
            <span className="text-muted">: </span>
            {renderValue(item, level + 1)}
            {i < entries.length - 1 ? <span className="text-muted">,</span> : null}
            {'\n'}
          </span>
        ))}
        <span className="text-muted">{`${closePad}}`}</span>
      </>
    );
  }
  return <span>{String(value)}</span>;
}

export type JsonViewProps = {
  /** Raw debug field (JSON string or plain text). */
  value: string | null;
  className?: string;
  /** Plain text (tool results of Read…, prompts): never try to parse. */
  plain?: boolean;
};

export function JsonView({ value, className, plain = false }: JsonViewProps) {
  if (value === null || value === '') {
    return <pre className={cn('font-mono text-small text-muted', className)}>(trống)</pre>;
  }
  const trimmed = value.trimStart();
  const looksJson = !plain && (trimmed.startsWith('{') || trimmed.startsWith('['));
  const parsed = looksJson ? parseJson(value) : value;
  return (
    <pre
      className={cn(
        'whitespace-pre-wrap break-words font-mono text-small leading-relaxed text-text',
        className,
      )}
    >
      {typeof parsed === 'string' ? parsed : renderValue(parsed, 0)}
    </pre>
  );
}
