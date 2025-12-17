import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import Flatpickr from 'react-flatpickr';
import { Korean } from 'flatpickr/dist/l10n/ko';
import clsx from 'clsx';
import { Paperclip, X } from 'phosphor-react';

import {
  updateTodo,
  updateMemo,
  uploadFile,
  type FeedItem,
  type Folder,
  type TodoPatch,
  type MemoPatch,
} from '@/lib/api';
import { buildMarkdownWithAttachments, extractUploadAttachments, type UploadAttachment } from '@/lib/markdownUploads';
import { Button } from './ui/Button';
import { Input } from './ui/Input';
import { Textarea } from './ui/Textarea';
import { useToast } from './ui/Toast';

const eqArray = (a: string[], b: string[]) => a.length === b.length && a.every((v, i) => v === b[i]);

export function ItemDetailEditor({
  item,
  folders,
  onClose,
}: {
  item: FeedItem;
  folders: Folder[];
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const isTodo = item.type === 'todo';

  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState<Date | null>(null);
  const [folderId, setFolderId] = useState<number | null>(null);
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');

  const [memoText, setMemoText] = useState('');
  const [memoAttachments, setMemoAttachments] = useState<UploadAttachment[]>([]);
  const [imagePreview, setImagePreview] = useState<{ src: string; alt: string } | null>(null);
  const memoFileInputRef = useRef<HTMLInputElement>(null);
  const [memoUploading, setMemoUploading] = useState(false);

  useEffect(() => {
    if (item.type === 'todo') {
      setTitle(item.title);
      setDueDate(item.due_at ? new Date(item.due_at) : null);
      setFolderId(item.folder_id);
      setTags(item.tags);
      setTagInput('');
      setMemoText('');
      setMemoAttachments([]);
      setImagePreview(null);
      return;
    }
    const extracted = extractUploadAttachments(item.content);
    setMemoText(extracted.text);
    setMemoAttachments(extracted.attachments);
    setFolderId(item.folder_id);
    setTags(item.tags);
    setTagInput('');
    setTitle('');
    setDueDate(null);
    setImagePreview(null);
  }, [item]);

  const todoPatch = useMemo(() => {
    if (item.type !== 'todo') return null;
    const patch: TodoPatch = {};
    if (title.trim() && title !== item.title) patch.title = title.trim();
    const nextDue = dueDate ? dueDate.toISOString() : null;
    if (nextDue !== (item.due_at ?? null)) patch.due_at = nextDue;
    if (folderId !== item.folder_id) patch.folder_id = folderId;
    if (!eqArray(tags, item.tags)) patch.tags = tags;
    return patch;
  }, [dueDate, folderId, item, tags, title]);

  const memoPatch = useMemo(() => {
    if (item.type !== 'memo') return null;
    const patch: MemoPatch = {};
    const nextContent = buildMarkdownWithAttachments(memoText, memoAttachments);
    if (nextContent !== item.content) patch.content = nextContent;
    if (folderId !== item.folder_id) patch.folder_id = folderId;
    if (!eqArray(tags, item.tags)) patch.tags = tags;
    return patch;
  }, [folderId, item, memoAttachments, memoText, tags]);

  const updateTodoMutation = useMutation({
    mutationFn: (patch: TodoPatch) => updateTodo(item.id, patch),
    onMutate: async (patch) => {
      await queryClient.cancelQueries({ queryKey: ['feed'] });
      const previous = queryClient.getQueriesData<FeedItem[]>({ queryKey: ['feed'] });
      queryClient.setQueriesData<FeedItem[]>({ queryKey: ['feed'] }, (old) => {
        if (!old) return old;
        const nowIso = new Date().toISOString();
        return old.map((t) => {
          if (t.type !== 'todo' || t.id !== item.id) return t;
          const next = { ...t };
          if (Object.prototype.hasOwnProperty.call(patch, 'title') && patch.title != null) next.title = patch.title;
          if (Object.prototype.hasOwnProperty.call(patch, 'description')) next.description = patch.description ?? null;
          if (Object.prototype.hasOwnProperty.call(patch, 'completed') && patch.completed != null) next.completed = patch.completed;
          if (Object.prototype.hasOwnProperty.call(patch, 'due_at')) next.due_at = patch.due_at ?? null;
          if (Object.prototype.hasOwnProperty.call(patch, 'folder_id')) next.folder_id = patch.folder_id ?? null;
          if (Object.prototype.hasOwnProperty.call(patch, 'tags') && patch.tags) next.tags = patch.tags;
          if (Object.prototype.hasOwnProperty.call(patch, 'sort_order')) next.sort_order = patch.sort_order ?? null;
          if (Object.prototype.hasOwnProperty.call(patch, 'pinned')) next.pinned = !!patch.pinned;
          if (Object.prototype.hasOwnProperty.call(patch, 'archived')) next.archived_at = patch.archived ? nowIso : null;
          next.updated_at = nowIso;
          return next;
        });
      });
      return { previous, patch };
    },
    onError: (_err, _patch, ctx) => {
      ctx?.previous?.forEach(([key, data]) => queryClient.setQueryData(key, data));
      pushToast({ kind: 'error', message: '할 일 저장에 실패했어요. 다시 시도해주세요.' });
    },
    onSuccess: (updated, _patch, ctx) => {
      queryClient.setQueriesData<FeedItem[]>({ queryKey: ['feed'] }, (old) =>
        old?.map((t) => (t.type === 'todo' && t.id === item.id ? updated : t))
      );
      queryClient.invalidateQueries({ queryKey: ['tags'] });
      queryClient.invalidateQueries({ queryKey: ['stats'] });
      const shouldInvalidateFeed =
        !!ctx?.patch &&
        (Object.prototype.hasOwnProperty.call(ctx.patch, 'tags') ||
          Object.prototype.hasOwnProperty.call(ctx.patch, 'folder_id') ||
          Object.prototype.hasOwnProperty.call(ctx.patch, 'archived'));
      if (shouldInvalidateFeed) queryClient.invalidateQueries({ queryKey: ['feed'] });
    },
  });

  const updateMemoMutation = useMutation({
    mutationFn: (patch: MemoPatch) => updateMemo(item.id, patch),
    onMutate: async (patch) => {
      await queryClient.cancelQueries({ queryKey: ['feed'] });
      const previous = queryClient.getQueriesData<FeedItem[]>({ queryKey: ['feed'] });
      queryClient.setQueriesData<FeedItem[]>({ queryKey: ['feed'] }, (old) => {
        if (!old) return old;
        const nowIso = new Date().toISOString();
        return old.map((m) => {
          if (m.type !== 'memo' || m.id !== item.id) return m;
          const next = { ...m };
          if (Object.prototype.hasOwnProperty.call(patch, 'title')) next.title = patch.title ?? null;
          if (Object.prototype.hasOwnProperty.call(patch, 'content') && patch.content != null) next.content = patch.content;
          if (Object.prototype.hasOwnProperty.call(patch, 'folder_id')) next.folder_id = patch.folder_id ?? null;
          if (Object.prototype.hasOwnProperty.call(patch, 'tags') && patch.tags) next.tags = patch.tags;
          if (Object.prototype.hasOwnProperty.call(patch, 'sort_order')) next.sort_order = patch.sort_order ?? null;
          if (Object.prototype.hasOwnProperty.call(patch, 'pinned')) next.pinned = !!patch.pinned;
          if (Object.prototype.hasOwnProperty.call(patch, 'archived')) next.archived_at = patch.archived ? nowIso : null;
          next.updated_at = nowIso;
          return next;
        });
      });
      return { previous, patch };
    },
    onError: (_err, _patch, ctx) => {
      ctx?.previous?.forEach(([key, data]) => queryClient.setQueryData(key, data));
      pushToast({ kind: 'error', message: '메모 저장에 실패했어요. 다시 시도해주세요.' });
    },
    onSuccess: (updated, _patch, ctx) => {
      queryClient.setQueriesData<FeedItem[]>({ queryKey: ['feed'] }, (old) =>
        old?.map((m) => (m.type === 'memo' && m.id === item.id ? updated : m))
      );
      queryClient.invalidateQueries({ queryKey: ['tags'] });
      queryClient.invalidateQueries({ queryKey: ['stats'] });
      const shouldInvalidateFeed =
        !!ctx?.patch &&
        (Object.prototype.hasOwnProperty.call(ctx.patch, 'tags') ||
          Object.prototype.hasOwnProperty.call(ctx.patch, 'folder_id') ||
          Object.prototype.hasOwnProperty.call(ctx.patch, 'archived'));
      if (shouldInvalidateFeed) queryClient.invalidateQueries({ queryKey: ['feed'] });
    },
  });

  const addTag = () => {
    const next = tagInput.trim().replace(/^#/, '');
    if (!next) return;
    if (tags.includes(next)) {
      setTagInput('');
      return;
    }
    setTags((prev) => [...prev, next]);
    setTagInput('');
  };

  const handleMemoFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    setMemoUploading(true);
    try {
      for (const file of files) {
        try {
          const uploaded = await uploadFile(file);
          const isImage = uploaded.content_type.startsWith('image/');
          const url = uploaded.url;
          const label = uploaded.filename || url.split('/').pop() || (isImage ? 'image' : 'file');
          const markdown = isImage ? `![](${url})` : `[${label}](${url})`;
          setMemoAttachments((prev) => [...prev, { kind: isImage ? 'image' : 'file', url, label, markdown }]);
        } catch {
          pushToast({ kind: 'error', message: `업로드 실패: ${file.name}` });
        }
      }
    } finally {
      setMemoUploading(false);
    }
  };

  const save = () => {
    if (isTodo) {
      if (!todoPatch || Object.keys(todoPatch).length === 0) return onClose();
      updateTodoMutation.mutate(todoPatch, { onSuccess: () => onClose() });
      return;
    }
    if (!memoPatch || Object.keys(memoPatch).length === 0) return onClose();
    updateMemoMutation.mutate(memoPatch, { onSuccess: () => onClose() });
  };

  return (
    <div className="space-y-4">
      {isTodo ? (
        <>
          <div className="space-y-2">
            <div className="text-xs font-semibold text-text-tertiary">할 일</div>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="할 일 제목" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-2">
              <div className="text-xs font-semibold text-text-tertiary">날짜</div>
              <Flatpickr
                value={dueDate ? [dueDate] : undefined}
                onChange={([date]) => setDueDate(date ?? null)}
                options={{ locale: Korean, disableMobile: true }}
                render={(props, ref) => (
                  <Input {...props} ref={ref as unknown as never} placeholder="날짜 선택" readOnly />
                )}
              />
            </div>
            <div className="space-y-2">
              <div className="text-xs font-semibold text-text-tertiary">폴더</div>
              <select
                className="flex h-9 w-full rounded-md border border-border bg-background px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary"
                value={folderId ?? 0}
                onChange={(e) => setFolderId(Number(e.target.value) || null)}
              >
                <option value={0}>미분류</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </>
      ) : (
        <>
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-text-tertiary">메모</div>
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8"
                  onClick={() => memoFileInputRef.current?.click()}
                  title="파일 업로드"
                  disabled={memoUploading}
                >
                  <Paperclip size={16} />
                </Button>
                <input
                  ref={memoFileInputRef}
                  type="file"
                  className="hidden"
                  multiple
                  onChange={handleMemoFilesSelected}
                />
              </div>
            </div>
            {memoAttachments.length > 0 && (
              <div className="flex flex-row flex-nowrap items-start gap-2 overflow-x-auto">
                {memoAttachments.map((a, idx) => (
                  <div
                    key={`${a.url}-${idx}`}
                    className="relative group shrink-0 overflow-hidden rounded-lg border border-border bg-surface"
                  >
                    <button
                      type="button"
                      className="absolute top-1 right-1 z-10 inline-flex h-6 w-6 items-center justify-center rounded-full bg-black/60 text-white opacity-0 group-hover:opacity-100 transition-opacity"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => setMemoAttachments((prev) => prev.filter((_, i) => i !== idx))}
                      title="첨부 삭제"
                    >
                      <X size={14} />
                    </button>
                    {a.kind === 'image' ? (
                      <button
                        type="button"
                        className="block"
                        onClick={() => setImagePreview({ src: a.url, alt: a.label })}
                        title="이미지 크게 보기"
                      >
                        <img
                          src={a.url}
                          alt={a.label}
                          className="h-24 w-24 object-cover"
                          loading="lazy"
                          draggable={false}
                        />
                      </button>
                    ) : (
                      <a
                        href={a.url}
                        target="_blank"
                        rel="noreferrer"
                        className="flex h-24 w-56 items-center gap-2 px-3 text-sm text-text hover:underline"
                      >
                        <span className="truncate">{a.label}</span>
                      </a>
                    )}
                  </div>
                ))}
              </div>
            )}
            <Textarea
              value={memoText}
              onChange={(e) => setMemoText(e.target.value)}
              minRows={8}
              placeholder="메모 내용을 입력하세요..."
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-2">
              <div className="text-xs font-semibold text-text-tertiary">폴더</div>
              <select
                className="flex h-9 w-full rounded-md border border-border bg-background px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary"
                value={folderId ?? 0}
                onChange={(e) => setFolderId(Number(e.target.value) || null)}
              >
                <option value={0}>미분류</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <div className="text-xs font-semibold text-text-tertiary">태그</div>
              <Input
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addTag();
                  }
                }}
                placeholder="태그 추가"
              />
            </div>
          </div>
        </>
      )}

      {isTodo && (
        <div className="space-y-2">
          <div className="text-xs font-semibold text-text-tertiary">태그</div>
          <Input
            value={tagInput}
            onChange={(e) => setTagInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addTag();
              }
            }}
            placeholder="태그 추가"
          />
        </div>
      )}

      {tags.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {tags.map((t) => (
            <button
              key={t}
              type="button"
              className="inline-flex items-center gap-1 rounded-full border border-border bg-surface px-3 py-1 text-xs text-text-secondary hover:bg-border"
              onClick={() => setTags((prev) => prev.filter((x) => x !== t))}
              title="클릭하여 제거"
            >
              <span>{t}</span>
              <X size={12} />
            </button>
          ))}
        </div>
      )}

      <div className="flex items-center justify-end gap-2 pt-2">
        <Button variant="ghost" onClick={onClose}>
          취소
        </Button>
        <Button
          variant="primary"
          onClick={save}
          isLoading={updateTodoMutation.isPending || updateMemoMutation.isPending}
          className={clsx(!isTodo && "min-w-24")}
        >
          저장
        </Button>
      </div>

      {imagePreview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setImagePreview(null)} />
          <div className="relative max-h-[90vh] max-w-[92vw]">
            <button
              type="button"
              className="absolute -top-3 -right-3 inline-flex h-9 w-9 items-center justify-center rounded-full bg-black/70 text-white hover:bg-black/80"
              onClick={() => setImagePreview(null)}
              title="닫기"
            >
              <X size={16} />
            </button>
            <img
              src={imagePreview.src}
              alt={imagePreview.alt}
              className="max-h-[90vh] max-w-[92vw] object-contain rounded-xl border border-border bg-background shadow-2xl"
              draggable={false}
            />
          </div>
        </div>
      )}
    </div>
  );
}
