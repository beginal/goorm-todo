export type UploadAttachment = {
  kind: 'image' | 'file';
  url: string;
  label: string;
  markdown: string;
};

function normalizeUploadUrl(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('/uploads/')) return trimmed;
  if (trimmed.startsWith('uploads/')) return `/${trimmed}`;
  return trimmed;
}

export function extractUploadAttachments(markdown: string): { text: string; attachments: UploadAttachment[] } {
  const attachmentsWithRanges: Array<{ start: number; end: number; attachment: UploadAttachment }> = [];

  const uploadPath = '(?:https?:\\/\\/[^)\\s]+)?\\/?uploads\\/[^)\\s]+';
  const imageRe = new RegExp(`!\\[([^\\]]*)\\]\\((${uploadPath})(?:\\s+\\"[^\\"]*\\")?\\)`, 'g');
  for (const match of markdown.matchAll(imageRe)) {
    const start = match.index ?? 0;
    const raw = match[0] || '';
    const url = normalizeUploadUrl(match[2] || '');
    const label = (match[1] || '').trim() || url.split('/').pop() || 'image';
    attachmentsWithRanges.push({
      start,
      end: start + raw.length,
      attachment: { kind: 'image', url, label, markdown: raw },
    });
  }

  const overlaps = (start: number, end: number) =>
    attachmentsWithRanges.some((r) => !(end <= r.start || start >= r.end));

  const fileRe = new RegExp(`\\[([^\\]]+)\\]\\((${uploadPath})(?:\\s+\\"[^\\"]*\\")?\\)`, 'g');
  for (const match of markdown.matchAll(fileRe)) {
    const start = match.index ?? 0;
    const raw = match[0] || '';
    const end = start + raw.length;
    if (overlaps(start, end)) continue; // skip inside image markdown
    const url = normalizeUploadUrl(match[2] || '');
    const label = (match[1] || '').trim() || url.split('/').pop() || 'file';
    attachmentsWithRanges.push({
      start,
      end,
      attachment: { kind: 'file', url, label, markdown: raw },
    });
  }

  attachmentsWithRanges.sort((a, b) => a.start - b.start);
  const attachments = attachmentsWithRanges.map((r) => r.attachment);

  if (attachmentsWithRanges.length === 0) return { text: markdown, attachments: [] };

  let cursor = 0;
  let text = '';
  for (const r of attachmentsWithRanges) {
    text += markdown.slice(cursor, r.start);
    cursor = r.end;
  }
  text += markdown.slice(cursor);

  text = text.trimEnd();
  return { text, attachments };
}

export function buildMarkdownWithAttachments(text: string, attachments: UploadAttachment[]): string {
  const body = text.trimEnd();
  const attachmentBlock = attachments.map((a) => a.markdown).join('\n');
  if (!attachmentBlock) return body;
  if (!body) return attachmentBlock;
  return `${body}\n\n${attachmentBlock}`;
}
