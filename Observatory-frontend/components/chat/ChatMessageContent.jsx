'use client';

/**
 * Safe, dependency-free markdown-lite renderer for AI chatbot responses.
 * Renders paragraphs, headings, bullets, numbered lists, bold text, inline code,
 * and fenced code blocks without dangerouslySetInnerHTML.
 */
function renderInline(text, keyPrefix) {
  const parts = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match;
  let idx = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={`${keyPrefix}-b-${idx}`} className="font-extrabold text-[var(--foreground)]">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code
          key={`${keyPrefix}-c-${idx}`}
          className="px-1.5 py-0.5 rounded bg-[var(--surface-subtle)] border border-[var(--border-subtle)] font-mono text-[11px] text-[var(--accent-orange)]"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    lastIndex = match.index + token.length;
    idx += 1;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

export default function ChatMessageContent({ content }) {
  const text = String(content || '');
  const segments = text.split(/(```[\s\S]*?```)/g);

  return (
    <div className="space-y-2 text-xs sm:text-[13px] leading-relaxed break-words">
      {segments.map((segment, segIdx) => {
        if (!segment) return null;

        if (segment.startsWith('```') && segment.endsWith('```')) {
          const inner = segment.slice(3, -3).replace(/^[a-zA-Z0-9_-]*\n/, '');
          return (
            <pre
              key={`code-${segIdx}`}
              className="p-3 rounded-xl bg-[#0c121a] text-slate-100 border-2 border-[var(--border-color)] font-mono text-[11px] overflow-x-auto"
            >
              <code>{inner.trimEnd()}</code>
            </pre>
          );
        }

        const lines = segment.split('\n');
        const blocks = [];
        let listItems = [];
        let listType = null;

        const flushList = (keySuffix) => {
          if (!listItems.length) return;
          if (listType === 'ol') {
            blocks.push(
              <ol key={`ol-${segIdx}-${keySuffix}`} className="list-decimal pl-5 space-y-1">
                {listItems.map((item, i) => (
                  <li key={i}>{renderInline(item, `ol-${segIdx}-${keySuffix}-${i}`)}</li>
                ))}
              </ol>
            );
          } else {
            blocks.push(
              <ul key={`ul-${segIdx}-${keySuffix}`} className="list-disc pl-5 space-y-1">
                {listItems.map((item, i) => (
                  <li key={i}>{renderInline(item, `ul-${segIdx}-${keySuffix}-${i}`)}</li>
                ))}
              </ul>
            );
          }
          listItems = [];
          listType = null;
        };

        lines.forEach((rawLine, lineIdx) => {
          const line = rawLine.trim();
          if (!line) {
            flushList(lineIdx);
            return;
          }

          const ulMatch = line.match(/^[-*]\s+(.*)$/);
          const olMatch = line.match(/^\d+\.\s+(.*)$/);
          const headingMatch = line.match(/^#{1,3}\s+(.*)$/);

          if (ulMatch) {
            if (listType !== 'ul') flushList(lineIdx);
            listType = 'ul';
            listItems.push(ulMatch[1]);
          } else if (olMatch) {
            if (listType !== 'ol') flushList(lineIdx);
            listType = 'ol';
            listItems.push(olMatch[1]);
          } else if (headingMatch) {
            flushList(lineIdx);
            blocks.push(
              <h4
                key={`h-${segIdx}-${lineIdx}`}
                className="font-extrabold uppercase tracking-wide text-[11px] sm:text-xs text-[var(--foreground)] pt-1"
              >
                {renderInline(headingMatch[1], `h-${segIdx}-${lineIdx}`)}
              </h4>
            );
          } else {
            flushList(lineIdx);
            blocks.push(
              <p key={`p-${segIdx}-${lineIdx}`}>
                {renderInline(line, `p-${segIdx}-${lineIdx}`)}
              </p>
            );
          }
        });

        flushList('end');
        return <div key={`seg-${segIdx}`} className="space-y-1.5">{blocks}</div>;
      })}
    </div>
  );
}
