import { Children, Fragment, isValidElement, memo, useEffect, useRef, useState, type HTMLAttributes, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { useMutation, useQueryClient, useQuery } from '@tanstack/react-query';
import {
  updateTodo,
  updateMemo,
  deleteTodo,
  deleteMemo,
  restoreTodo,
  restoreMemo,
  requestPermanentDeleteTodo,
  confirmPermanentDeleteTodo,
  requestPermanentDeleteMemo,
  confirmPermanentDeleteMemo,
  type TodoPatch,
  type MemoPatch,
  type FeedItem as FeedItemType,
  fetchTagConfigs,
  setTagConfig,
  type Folder,
} from '@/lib/api';
import { ArchiveBox, ArrowCounterClockwise, Check, CheckCircle, CalendarCheck, Circle, CopySimple, DotsSixVertical, DotsThreeVertical, Notepad, PushPinSimple, Trash, X } from 'phosphor-react';
import ReactMarkdown from 'react-markdown';
import clsx from 'clsx';
import { format } from 'date-fns';
import { ko } from 'date-fns/locale';
import { Button } from './ui/Button';
import { Input } from './ui/Input';
import { Textarea } from './ui/Textarea';
import { Modal } from './ui/Modal';
import { useToast } from './ui/Toast';
import { TagColorPicker } from './TagColorPicker';
import { FolderIcon as MaterialFolderIcon, normalizeFolderIcon } from './icons/folderIcons';
import { buildMarkdownWithAttachments, extractUploadAttachments, type UploadAttachment } from '@/lib/markdownUploads';
import { remarkListClasses } from '@/lib/remarkListClasses';
import type { CodeToken } from '@/lib/syntaxHighlight';

interface Props {
  item: FeedItemType;
  folderMap: Record<number, Folder>;
  isTrashView?: boolean;
  isReordering?: boolean;
  isDragging?: boolean;
  dragOver?: 'before' | 'after' | null;
  highlightQuery?: string;
  selectionMode?: boolean;
  selected?: boolean;
  onToggleSelect?: (key: string) => void;
  onStartReorder?: (e: ReactPointerEvent<HTMLButtonElement>, item: FeedItemType, cardEl: HTMLElement) => void;
  onOpenDetail?: (item: FeedItemType) => void;
}

// Helper: Hashing for default colors
const getHashColor = (tagName: string) => {
  let hash = 0;
  for (let i = 0; i < tagName.length; i++) {
     hash = tagName.charCodeAt(i) + ((hash << 5) - hash);
  }
  const index = Math.abs(hash % 10);
  return `var(--tag-${index})`; // Relies on CSS vars defined in index.css/tailwind
};

function HighlightedCode({
  code,
  language,
  className,
  ...props
}: {
  code: string;
  language?: string;
  className?: string;
} & HTMLAttributes<HTMLElement>) {
  const [tokens, setTokens] = useState<CodeToken[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    setTokens(null);
    (async () => {
      try {
        const mod = await import('@/lib/syntaxHighlight');
        if (cancelled) return;
        setTokens(mod.highlightCode(code, language));
      } catch {
        if (cancelled) return;
        setTokens([{ text: code }]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [code, language]);

  const rendered = tokens ?? [{ text: code }];
  return (
    <code className={clsx("font-mono text-xs leading-relaxed", className)} {...props}>
      {rendered.map((t, idx) =>
        t.className ? (
          <span key={idx} className={t.className}>
            {t.text}
          </span>
        ) : (
          <span key={idx}>{t.text}</span>
        )
      )}
    </code>
  );
}

export const FeedItem = memo(function FeedItem({
  item,
  folderMap,
  isTrashView = false,
  isReordering = false,
  isDragging = false,
  dragOver,
  highlightQuery,
  selectionMode = false,
  selected = false,
  onToggleSelect,
  onStartReorder,
  onOpenDetail,
}: Props) {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const { data: tagConfigs } = useQuery({ queryKey: ['tagConfigs'], queryFn: fetchTagConfigs });
  const [copied, setCopied] = useState(false);
  const cardRef = useRef<HTMLDivElement | null>(null);
  
  // Tag Color Map Construction
  const tagColorMap: Record<string, string> = {};
  tagConfigs?.forEach(c => tagColorMap[c.tag_name] = c.color_var);

  const getTagColor = (tagName: string) => {
    if (tagColorMap[tagName]) return `var(${tagColorMap[tagName]})`;
    return getHashColor(tagName);
  };

  // Tag Picker Popover State
  const [pickerOpen, setPickerOpen] = useState<{tag: string, anchor: HTMLElement} | null>(null);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [actionMenuOpen, setActionMenuOpen] = useState<{ anchor: HTMLElement } | null>(null);

  const isTodo = item.type === 'todo';
  const todoItem = item.type === 'todo' ? item : null;
  const memoItem = item.type === 'memo' ? item : null;
  const isPinned = !!item.pinned;
  const menuLocked = isPinned && !isTrashView;
  
  const updateTodoMutation = useMutation({
    mutationFn: (d: TodoPatch) => updateTodo(item.id, d),
    onMutate: async (patch) => {
      await queryClient.cancelQueries({ queryKey: ['feed'] });
      const previous = queryClient.getQueriesData<FeedItemType[]>({ queryKey: ['feed'] });
      queryClient.setQueriesData<FeedItemType[]>({ queryKey: ['feed'] }, (old) => {
        if (!old) return old;
        const nowIso = new Date().toISOString();
        return old.map((t) => {
          if (t.type !== 'todo' || t.id !== item.id) return t;
          const next = { ...t } as Extract<FeedItemType, { type: 'todo' }>;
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
      queryClient.setQueriesData<FeedItemType[]>({ queryKey: ['feed'] }, (old) =>
        old?.map((t) => (t.type === 'todo' && t.id === item.id ? updated : t))
      );
      const shouldInvalidateTags =
        !!ctx?.patch &&
        (Object.prototype.hasOwnProperty.call(ctx.patch, 'tags') ||
          Object.prototype.hasOwnProperty.call(ctx.patch, 'archived'));
      if (shouldInvalidateTags) queryClient.invalidateQueries({ queryKey: ['tags'] });
      const shouldInvalidateFeed =
        !!ctx?.patch &&
        (Object.prototype.hasOwnProperty.call(ctx.patch, 'tags') ||
          Object.prototype.hasOwnProperty.call(ctx.patch, 'folder_id') ||
          Object.prototype.hasOwnProperty.call(ctx.patch, 'archived'));
      if (shouldInvalidateFeed) queryClient.invalidateQueries({ queryKey: ['feed'] });
      const shouldInvalidateStats =
        !!ctx?.patch &&
        (Object.prototype.hasOwnProperty.call(ctx.patch, 'completed') ||
          Object.prototype.hasOwnProperty.call(ctx.patch, 'due_at') ||
          Object.prototype.hasOwnProperty.call(ctx.patch, 'folder_id') ||
          Object.prototype.hasOwnProperty.call(ctx.patch, 'archived'));
      if (shouldInvalidateStats) queryClient.invalidateQueries({ queryKey: ['stats'] });
    },
  });
  const updateMemoMutation = useMutation({
    mutationFn: (d: MemoPatch) => updateMemo(item.id, d),
    onMutate: async (patch) => {
      await queryClient.cancelQueries({ queryKey: ['feed'] });
      const previous = queryClient.getQueriesData<FeedItemType[]>({ queryKey: ['feed'] });
      queryClient.setQueriesData<FeedItemType[]>({ queryKey: ['feed'] }, (old) => {
        if (!old) return old;
        const nowIso = new Date().toISOString();
        return old.map((m) => {
          if (m.type !== 'memo' || m.id !== item.id) return m;
          const next = { ...m } as Extract<FeedItemType, { type: 'memo' }>;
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
      queryClient.setQueriesData<FeedItemType[]>({ queryKey: ['feed'] }, (old) =>
        old?.map((m) => (m.type === 'memo' && m.id === item.id ? updated : m))
      );
      const shouldInvalidateTags =
        !!ctx?.patch &&
        (Object.prototype.hasOwnProperty.call(ctx.patch, 'tags') ||
          Object.prototype.hasOwnProperty.call(ctx.patch, 'archived'));
      if (shouldInvalidateTags) queryClient.invalidateQueries({ queryKey: ['tags'] });
      const shouldInvalidateFeed =
        !!ctx?.patch &&
        (Object.prototype.hasOwnProperty.call(ctx.patch, 'tags') ||
          Object.prototype.hasOwnProperty.call(ctx.patch, 'folder_id') ||
          Object.prototype.hasOwnProperty.call(ctx.patch, 'archived'));
      if (shouldInvalidateFeed) queryClient.invalidateQueries({ queryKey: ['feed'] });
      const shouldInvalidateStats =
        !!ctx?.patch &&
        (Object.prototype.hasOwnProperty.call(ctx.patch, 'folder_id') ||
          Object.prototype.hasOwnProperty.call(ctx.patch, 'archived'));
      if (shouldInvalidateStats) queryClient.invalidateQueries({ queryKey: ['stats'] });
    },
  });
  const deleteTodoMutation = useMutation({
    mutationFn: deleteTodo,
    onSuccess: (_data, todoId) => {
      queryClient.invalidateQueries({ queryKey: ['feed'] });
      queryClient.invalidateQueries({ queryKey: ['tags'] });
      queryClient.invalidateQueries({ queryKey: ['stats'] });
      pushToast({
        kind: 'success',
        message: '할 일을 휴지통으로 이동했어요.',
        actionLabel: '되돌리기',
        onAction: () => restoreTodoMutation.mutate(todoId),
        durationMs: 5000,
      });
    },
    onError: () => {
      pushToast({ kind: 'error', message: '삭제에 실패했어요. 다시 시도해주세요.' });
    },
  });
  const deleteMemoMutation = useMutation({
    mutationFn: deleteMemo,
    onSuccess: (_data, memoId) => {
      queryClient.invalidateQueries({ queryKey: ['feed'] });
      queryClient.invalidateQueries({ queryKey: ['tags'] });
      queryClient.invalidateQueries({ queryKey: ['stats'] });
      pushToast({
        kind: 'success',
        message: '메모를 휴지통으로 이동했어요.',
        actionLabel: '되돌리기',
        onAction: () => restoreMemoMutation.mutate(memoId),
        durationMs: 5000,
      });
    },
    onError: () => {
      pushToast({ kind: 'error', message: '삭제에 실패했어요. 다시 시도해주세요.' });
    },
  });
  const restoreTodoMutation = useMutation({
    mutationFn: restoreTodo,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['feed'] });
      queryClient.invalidateQueries({ queryKey: ['tags'] });
      queryClient.invalidateQueries({ queryKey: ['stats'] });
    },
    onError: () => {
      pushToast({ kind: 'error', message: '복구에 실패했어요. 다시 시도해주세요.' });
    },
  });
  const restoreMemoMutation = useMutation({
    mutationFn: restoreMemo,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['feed'] });
      queryClient.invalidateQueries({ queryKey: ['tags'] });
      queryClient.invalidateQueries({ queryKey: ['stats'] });
    },
    onError: () => {
      pushToast({ kind: 'error', message: '복구에 실패했어요. 다시 시도해주세요.' });
    },
  });
  const permanentDeleteTodoMutation = useMutation({
    mutationFn: async (id: number) => {
      const { confirm_token } = await requestPermanentDeleteTodo(id);
      await confirmPermanentDeleteTodo(id, confirm_token);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['feed'] });
      queryClient.invalidateQueries({ queryKey: ['tags'] });
      queryClient.invalidateQueries({ queryKey: ['stats'] });
    },
    onError: () => {
      pushToast({ kind: 'error', message: '영구 삭제에 실패했어요. 다시 시도해주세요.' });
    },
  });
  const permanentDeleteMemoMutation = useMutation({
    mutationFn: async (id: number) => {
      const { confirm_token } = await requestPermanentDeleteMemo(id);
      await confirmPermanentDeleteMemo(id, confirm_token);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['feed'] });
      queryClient.invalidateQueries({ queryKey: ['tags'] });
      queryClient.invalidateQueries({ queryKey: ['stats'] });
    },
    onError: () => {
      pushToast({ kind: 'error', message: '영구 삭제에 실패했어요. 다시 시도해주세요.' });
    },
  });

  const confirmDelete = () => {
    if (isTrashView) {
      if (isTodo) permanentDeleteTodoMutation.mutate(item.id);
      else permanentDeleteMemoMutation.mutate(item.id);
    } else {
      if (isTodo) deleteTodoMutation.mutate(item.id);
      else deleteMemoMutation.mutate(item.id);
    }
    setDeleteModalOpen(false);
  };

  const togglePinned = () => {
    if (isTrashView) return;
    if (todoItem) updateTodoMutation.mutate({ pinned: !todoItem.pinned });
    if (memoItem) updateMemoMutation.mutate({ pinned: !memoItem.pinned });
  };

  const toggleArchived = () => {
    if (isTrashView) return;
    if (todoItem) updateTodoMutation.mutate({ archived: !todoItem.archived_at });
    if (memoItem) updateMemoMutation.mutate({ archived: !memoItem.archived_at });
  };

  const copyItem = async () => {
    try {
      if (todoItem) {
        await navigator.clipboard.writeText(todoItem.title);
      } else if (memoItem) {
        await navigator.clipboard.writeText(memoItem.content);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1000);
    } catch {
      // ignore
    }
  };

  const handleToggle = () => {
    if (isTrashView) return;
    if (!isTodo) return;
    const prev = !!item.completed;
    const next = !prev;
    updateTodoMutation.mutate(
      { completed: next },
      {
        onSuccess: () => {
          pushToast({
            kind: 'success',
            message: next ? '완료했어요.' : '완료를 해제했어요.',
            actionLabel: '되돌리기',
            onAction: () => updateTodoMutation.mutate({ completed: prev }),
            durationMs: 5000,
          });
        },
      }
    );
  };

  const mainTag = item.tags[0];
  const accentColor = mainTag ? getTagColor(mainTag) : 'rgb(var(--color-border) / 0.6)';
  const itemKey = `${item.type}-${item.id}`;
  const isDraggingCard = isDragging;
  const hideWhileDragging = isDragging ? "opacity-0" : undefined;
  const cardPaddingY = isTodo ? "py-[5px]" : "py-[15px]";

  return (
    <>
		      <div 
		        className={clsx(
		          "relative flex bg-background border border-border shadow-sm transition-all group hover:shadow-md rounded-lg gap-2.5 px-2.5",
			          isTodo ? "items-center" : "items-start",
	              cardPaddingY,
			          isTodo && item.completed && "opacity-60 bg-surface",
			          isDraggingCard && "opacity-30 bg-surface border-dashed shadow-none",
			        )}
        data-item-key={itemKey}
        style={{ borderLeft: `4px solid ${accentColor}` }}
        ref={cardRef}
	        onDoubleClick={(e) => {
	          if (!onOpenDetail) return;
	          if (isReordering) return;
	          const target = e.target as HTMLElement | null;
	          if (!target) return;
	          if (target.closest('button, input, textarea, a')) return;
	          onOpenDetail(item);
	        }}
	      >
        {dragOver && (
          <div
            className={clsx(
              "absolute left-0 right-0 h-0.5 bg-primary",
              dragOver === 'before' ? "top-0" : "bottom-0"
            )}
          />
        )}

	        {/* Drag Handle */}
          {selectionMode ? (
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onToggleSelect?.(itemKey);
              }}
              onMouseDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              className={clsx(
                "flex-shrink-0 inline-flex items-center justify-center p-1 rounded-md hover:bg-surface",
                selected ? "text-primary" : "text-text-tertiary hover:text-text",
                hideWhileDragging
              )}
              title={selected ? "선택 해제" : "선택"}
              aria-pressed={selected}
              aria-label="선택"
            >
              {selected ? <CheckCircle size={18} weight="fill" /> : <Circle size={18} />}
            </button>
          ) : (
		        <button
		          type="button"
              onPointerDown={(e) => {
                if (isPinned) return;
                if (e.button !== 0) return;
                const card = cardRef.current;
                if (!card) return;
                e.preventDefault();
                e.stopPropagation();
                onStartReorder?.(e, item, card);
              }}
              onClick={(e) => {
                if (!isPinned || isTrashView) return;
                e.preventDefault();
                e.stopPropagation();
                togglePinned();
              }}
              onContextMenu={(e) => e.preventDefault()}
		          className={clsx(
		            "flex-shrink-0 inline-flex items-center justify-center p-1 rounded-md text-text-tertiary hover:text-text hover:bg-surface",
                isPinned
                  ? isTrashView
                    ? "cursor-default"
                    : "cursor-pointer text-primary hover:bg-primary/10"
                  : "cursor-grab active:cursor-grabbing",
                hideWhileDragging
		          )}
		          title={isPinned ? (isTrashView ? "고정됨" : "고정 해제") : "드래그하여 정렬"}
		          aria-label="드래그 핸들"
		        >
              {isPinned ? <PushPinSimple size={18} weight="fill" /> : <DotsSixVertical size={18} />}
            </button>
          )}

	        {/* Icon / Checkbox */}
		        <div className={clsx("flex-shrink-0 w-5 h-5 flex items-center justify-center", hideWhileDragging)}>
          {isTodo ? (
            <input 
              type="checkbox" 
              checked={item.completed} 
              onChange={handleToggle}
              disabled={isTrashView}
              className="w-4 h-4 text-primary border-gray-300 rounded focus:ring-primary cursor-pointer accent-primary transition-transform active:scale-95"
            />
          ) : (
            <Notepad size={16} className="text-text-tertiary" />
          )}
        </div>

	        {/* Content */}
	        <div className={clsx("flex-1 min-w-0", isTodo ? "" : "space-y-1.5", hideWhileDragging)}>
          {isTodo ? (
            <div className="flex flex-col md:flex-row md:items-center gap-1.5 md:gap-2.5 min-w-0">
              <div className="min-w-0 flex-1">
                <EditableField
                  value={item.title}
                  isTitle
                  type={item.type}
                  onSave={(val) => updateTodoMutation.mutate({ title: val })}
                  readOnly={isTrashView}
                  highlightQuery={highlightQuery}
                />
              </div>

              {(item.tags.length > 0 || (item.folder_id && folderMap[item.folder_id]) || item.due_at) && (
                <div className="flex items-center gap-2 md:gap-2.5 min-w-0 overflow-x-auto md:overflow-visible md:flex-shrink-0">
                  {/* Meta (tags → folder → date) */}
                  {item.tags.length > 0 && (
                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      {item.tags.slice(0, 2).map((tag) => {
                        const color = getTagColor(tag);
                        return (
                          <button
                            key={tag}
                            type="button"
                            onClick={(e) => {
                              if (isTrashView) return;
                              setPickerOpen({ tag, anchor: e.currentTarget });
                            }}
                            className="inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium transition-colors hover:brightness-105"
                            style={{
                              color,
                              backgroundColor: `color-mix(in srgb, ${color} 18%, transparent)`,
                              borderColor: `color-mix(in srgb, ${color} 38%, transparent)`,
                            }}
                            title={tag}
                          >
                            {tag}
                          </button>
                        );
                      })}
                      {item.tags.length > 2 && (
                        <span className="inline-flex items-center rounded-md border border-border bg-surface px-2 py-0.5 text-xs text-text-tertiary tabular-nums">
                          +{item.tags.length - 2}
                        </span>
                      )}
                    </div>
                  )}

                  {item.folder_id && folderMap[item.folder_id] && (
                    (() => {
                      const folder = folderMap[item.folder_id!];
                      const color = folder.color_var ? `var(${folder.color_var})` : null;
                      const style = color ? { color } : undefined;
                      return (
                        <div className="flex items-center gap-1 flex-shrink-0 text-xs font-medium" style={style} title={folder.name}>
                          <span className="inline-flex h-4 w-4 items-center justify-center">
                            <MaterialFolderIcon icon={normalizeFolderIcon(folder.icon)} size={16} />
                          </span>
                          <span className="max-w-[10rem] truncate">{folder.name}</span>
                        </div>
                      );
                    })()
                  )}

                  {item.due_at && (
                    <span className="inline-flex items-center gap-1 text-xs text-text-secondary flex-shrink-0">
                      <CalendarCheck size={14} weight="bold" />
                      {format(new Date(item.due_at), 'MMM d', { locale: ko })}
                    </span>
                  )}
                </div>
              )}
            </div>
          ) : (
            <>
              <EditableField
                value={item.content}
                type={item.type}
                placeholder="메모 내용..."
                markdown
                onSave={(val) => updateMemoMutation.mutate({ content: val })}
                readOnly
                highlightQuery={highlightQuery}
              />

              {(item.tags.length > 0 || (item.folder_id && folderMap[item.folder_id])) && (
                <div className="flex flex-wrap items-center gap-2 pt-1.5 text-xs">
                  {item.tags.slice(0, 3).map((tag) => {
                    const color = getTagColor(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={(e) => {
                          if (isTrashView) return;
                          setPickerOpen({ tag, anchor: e.currentTarget });
                        }}
                        className="inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium transition-colors hover:brightness-105"
                        style={{
                          color,
                          backgroundColor: `color-mix(in srgb, ${color} 18%, transparent)`,
                          borderColor: `color-mix(in srgb, ${color} 38%, transparent)`,
                        }}
                        title={tag}
                      >
                        {tag}
                      </button>
                    );
                  })}
                  {item.tags.length > 3 && (
                    <span className="inline-flex items-center rounded-md border border-border bg-surface px-2 py-0.5 text-xs text-text-tertiary tabular-nums">
                      +{item.tags.length - 3}
                    </span>
                  )}

                  {item.folder_id && folderMap[item.folder_id] && (
                    (() => {
                      const folder = folderMap[item.folder_id!];
                      const color = folder.color_var ? `var(${folder.color_var})` : null;
                      const style = color ? { color } : undefined;
                      return (
                        <span
                          className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2 py-0.5 text-xs font-medium"
                          style={style}
                          title={folder.name}
                        >
                          <span className="inline-flex h-4 w-4 items-center justify-center">
                            <MaterialFolderIcon icon={normalizeFolderIcon(folder.icon)} size={16} />
                          </span>
                          <span className="truncate max-w-[12rem]">{folder.name}</span>
                        </span>
                      );
                    })()
                  )}
                </div>
              )}
            </>
          )}
        </div>

	        {/* Actions */}
	        <div className={clsx("flex items-center opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-all", hideWhileDragging)}>
	          <Button
	            variant="ghost"
	            size="icon"
            disabled={menuLocked}
            onClick={(e) => {
              if (menuLocked) return;
              setActionMenuOpen({ anchor: e.currentTarget });
            }}
            className="text-text-tertiary hover:text-text hover:bg-surface"
            title={menuLocked ? "고정된 항목은 메뉴를 열 수 없어요" : "메뉴"}
          >
            <DotsThreeVertical size={18} />
          </Button>
        </div>

      {/* Tag Color Picker Popover */}
        {!isTrashView && pickerOpen && (
          <TagColorPicker 
             anchor={pickerOpen.anchor}
             onClose={() => setPickerOpen(null)}
             selected={tagColorMap[pickerOpen.tag] ?? null}
             onSelect={async (colorVar: string) => {
                await setTagConfig(pickerOpen.tag, colorVar);
                queryClient.invalidateQueries({ queryKey:['tagConfigs'] });
                queryClient.invalidateQueries({ queryKey:['tags'] });
                setPickerOpen(null);
             }}
          />
        )}
      </div>

      {actionMenuOpen && (
        (() => {
          const rect = actionMenuOpen.anchor.getBoundingClientRect();
          const approxWidth = 200;
          const approxHeight = 260;
          const preferredTop = rect.bottom + 8;
          const preferredLeft = rect.right - approxWidth;
          const top =
            preferredTop + approxHeight > window.innerHeight
              ? Math.max(8, rect.top - approxHeight - 8)
              : Math.max(8, preferredTop);
          const left = Math.min(Math.max(8, preferredLeft), window.innerWidth - approxWidth - 8);

          const pinned = !!(todoItem?.pinned || memoItem?.pinned);
          const archived = !!(todoItem?.archived_at || memoItem?.archived_at);

          const close = () => setActionMenuOpen(null);

          const doRestore = () => {
            if (isTodo) restoreTodoMutation.mutate(item.id);
            else restoreMemoMutation.mutate(item.id);
            close();
          };

          const doDelete = () => {
            close();
            setDeleteModalOpen(true);
          };

          const doOpenDetail = () => {
            onOpenDetail?.(item);
            close();
          };

          const doCopy = async () => {
            await copyItem();
            close();
          };

          const doTogglePinned = () => {
            togglePinned();
            close();
          };

          const doToggleArchived = () => {
            toggleArchived();
            close();
          };

          return (
            <>
              <div className="fixed inset-0 z-40" onClick={close} />
              <div
                className="fixed z-50 w-[200px] rounded-lg border border-border bg-background shadow-lg p-1"
                style={{ top, left }}
                onClick={(e) => e.stopPropagation()}
              >
                {!isTrashView && (
                  <>
                    {onOpenDetail && (
                      <>
                        <MenuItem icon={<Notepad size={16} />} label="상세 수정" onClick={doOpenDetail} />
                        <div className="my-1 h-px bg-border" />
                      </>
                    )}
                    <MenuItem
                      icon={<PushPinSimple size={16} weight={pinned ? 'fill' : 'regular'} />}
                      label={pinned ? '고정 해제' : '고정'}
                      onClick={doTogglePinned}
                    />
                    <MenuItem
                      icon={copied ? <Check size={16} weight="bold" /> : <CopySimple size={16} />}
                      label="복사"
                      onClick={doCopy}
                    />
                    <MenuItem
                      icon={<ArchiveBox size={16} weight={archived ? 'fill' : 'regular'} />}
                      label={archived ? '보관 해제' : '보관'}
                      onClick={doToggleArchived}
                    />
                    <div className="my-1 h-px bg-border" />
                  </>
                )}

                {isTrashView && (
                  <>
                    <MenuItem icon={<ArrowCounterClockwise size={16} />} label="복구" onClick={doRestore} />
                    <div className="my-1 h-px bg-border" />
                  </>
                )}

                <MenuItem
                  icon={<Trash size={16} />}
                  label={isTrashView ? '영구 삭제' : '휴지통으로 이동'}
                  onClick={doDelete}
                  danger
                />
              </div>
            </>
          );
        })()
      )}

      <Modal
        isOpen={deleteModalOpen}
        onClose={() => setDeleteModalOpen(false)}
        title={isTrashView ? (isTodo ? "할 일 영구 삭제" : "메모 영구 삭제") : (isTodo ? "할 일 삭제" : "메모 삭제")}
        description={
          isTrashView
            ? "정말로 영구 삭제하시겠습니까? 이 작업은 되돌릴 수 없습니다."
            : "휴지통으로 이동하시겠습니까? 나중에 휴지통에서 복구할 수 있습니다."
        }
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteModalOpen(false)}>취소</Button>
            <Button variant="danger" onClick={confirmDelete}>{isTrashView ? "영구 삭제" : "휴지통으로 이동"}</Button>
          </>
        }
      />
	    </>
	  );
	});

function MenuItem({
  icon,
  label,
  onClick,
  danger = false,
}: {
  icon: ReactNode;
  label: string;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={clsx(
        "w-full flex items-center gap-2 rounded-md px-2 py-2 text-sm transition-colors",
        danger ? "text-danger hover:bg-danger/10" : "text-text hover:bg-surface"
      )}
    >
      <span className={clsx("w-5 flex items-center justify-center", danger ? "text-danger" : "text-text-tertiary")}>
        {icon}
      </span>
      <span className="flex-1 text-left">{label}</span>
    </button>
  );
}

// Editable Field Component
interface EditableFieldProps {
  value: string;
  onSave: (val: string) => void;
  isTitle?: boolean;
  type?: 'todo' | 'memo';
  placeholder?: string;
  markdown?: boolean;
  hidden?: boolean;
  readOnly?: boolean;
  highlightQuery?: string;
}

function EditableField({ value, onSave, isTitle, placeholder, markdown, hidden, readOnly, highlightQuery }: EditableFieldProps) {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [localValue, setLocalValue] = useState(value);
  const lastSyncedValueRef = useRef(value);
  const [attachments, setAttachments] = useState<UploadAttachment[]>([]);
  const [imagePreview, setImagePreview] = useState<{ src: string; alt: string } | null>(null);
  const highlight = (highlightQuery || '').trim();

  const renderHighlightedText = (text: string) => {
    if (!highlight) return text;
    const query = highlight.toLowerCase();
    if (!query) return text;
    const lower = text.toLowerCase();
    const parts: ReactNode[] = [];
    let cursor = 0;
    let hit = 0;
    while (cursor < text.length) {
      const idx = lower.indexOf(query, cursor);
      if (idx === -1) {
        parts.push(text.slice(cursor));
        break;
      }
      if (idx > cursor) parts.push(text.slice(cursor, idx));
      const match = text.slice(idx, idx + highlight.length);
      parts.push(
        <mark key={`m${hit++}-${idx}`} className="rounded-sm bg-primary/15 px-0.5 text-text">
          {match}
        </mark>
      );
      cursor = idx + highlight.length;
    }
    return parts;
  };

  // Sync props to state if props change from outside
  useEffect(() => {
    if (isEditing) return;
    if (lastSyncedValueRef.current === value) return;
    lastSyncedValueRef.current = value;
    setLocalValue(value);
  }, [value, isEditing]);
  useEffect(() => {
    if (!isEditing) setAttachments([]);
    if (!isEditing || !markdown) return;
    const extracted = extractUploadAttachments(value);
    setLocalValue(extracted.text);
    setAttachments(extracted.attachments);
  }, [isEditing, markdown, value]);

  if (hidden) return null;

  if (isEditing) {
    const finish = () => {
      setIsEditing(false);
      const next = markdown ? buildMarkdownWithAttachments(localValue, attachments) : localValue;
      if (next !== value) onSave(next);
    };
    return (
       <div className="w-full" ref={editorRef}>
         {isTitle ? (
           <Input
             value={localValue}
             onChange={(e) => setLocalValue(e.target.value)}
             onBlur={() => finish()}
             onKeyDown={(e) => {
               if (e.key === 'Enter') {
                 e.preventDefault();
                 e.currentTarget.blur();
               }
             }}
             autoFocus
             className="h-auto border-0 rounded-none bg-transparent px-0 py-0 shadow-none focus-visible:ring-0 font-normal text-text text-sm"
             placeholder={placeholder}
           />
         ) : (
           <>
	             {markdown && attachments.length > 0 && (
	               <div className="mb-2 flex flex-row flex-nowrap items-start gap-2 overflow-x-auto">
	                 {attachments.map((a, idx) => (
	                   <div
	                     key={`${a.url}-${idx}`}
	                     className="relative group shrink-0 overflow-hidden rounded-lg border border-border bg-surface"
	                   >
                     <button
                       type="button"
                       className="absolute top-1 right-1 z-10 inline-flex h-6 w-6 items-center justify-center rounded-full bg-black/60 text-white opacity-0 group-hover:opacity-100 transition-opacity"
                       onMouseDown={(e) => e.preventDefault()}
                       onClick={() => setAttachments((prev) => prev.filter((_, i) => i !== idx))}
                       title="첨부 삭제"
                     >
                       <X size={14} />
                     </button>
                     {a.kind === 'image' ? (
                       <img
                         src={a.url}
                         alt={a.label}
                         className="h-24 w-24 object-cover"
                         loading="lazy"
                         draggable={false}
                       />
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
               value={localValue}
               onChange={(e) => setLocalValue(e.target.value)}
               onBlur={(e) => {
                 const next = e.relatedTarget as HTMLElement | null;
                 if (next && editorRef.current?.contains(next)) return;
                 finish();
               }}
               autoFocus
               minRows={1}
               className="w-full resize-none border-0 rounded-none outline-none focus:ring-0 p-0 bg-transparent block shadow-none focus-visible:ring-0 leading-relaxed text-sm text-text"
               placeholder={placeholder}
             />
           </>
         )}
       </div>
    );
  }

	const renderSoftBreaks = (nodes: ReactNode) =>
	    Children.map(nodes, (child, idx) => {
	      if (typeof child !== 'string') return child;
	      const normalized = child.replace(/^\n+/, '');
	      if (!normalized.includes('\n')) return renderHighlightedText(normalized);
      return normalized.split('\n').map((line, lineIdx) => (
        <Fragment key={`t${idx}-${lineIdx}`}>
          {lineIdx > 0 ? <br /> : null}
          {renderHighlightedText(line)}
        </Fragment>
      ));
    });

	  const displayValue = localValue;
	  const extracted = markdown ? extractUploadAttachments(displayValue) : null;
	  const markdownText = markdown ? (extracted?.text ?? '') : displayValue;
	  const markdownAttachments = markdown ? (extracted?.attachments ?? []) : [];
	  const hasContent = markdown
	    ? markdownText.trim().length > 0 || markdownAttachments.length > 0
	    : displayValue.trim().length > 0;

	  return (
	    <div 
      onClick={() => {
        if (readOnly) return;
        setIsEditing(true);
      }}
      className={clsx(
        readOnly ? "cursor-default min-h-[1.2rem]" : "cursor-text min-h-[1.2rem]",
	        isTitle
	          ? "font-normal text-text text-sm truncate whitespace-nowrap overflow-hidden"
	          : markdown
	            ? "text-sm text-text leading-snug whitespace-normal"
	            : "text-sm text-text leading-relaxed whitespace-pre-wrap",
	        !hasContent && "text-gray-300 italic"
	      )}
	    >
			      {hasContent ? (
		          markdown ? (
		            <div className="markdown-body">
		              {markdownText.trim().length > 0 && (
		                <ReactMarkdown
		                  remarkPlugins={[remarkListClasses]}
		                  components={{
		                    p: ({ node, children, ...props }) => {
		                      void node;
		                      return (
                            <p className="m-0 whitespace-pre-wrap leading-snug" {...props}>
                              {renderSoftBreaks(children)}
                            </p>
                          );
		                    },
		                    a: ({ node, ...props }) => {
		                      void node;
		                      return (
		                        <a className="text-primary hover:underline" target="_blank" rel="noreferrer" {...props} />
		                      );
		                    },
		                    img: ({ node, ...props }) => {
		                      void node;
		                      const src = typeof props.src === 'string' ? props.src : '';
		                      const alt = typeof props.alt === 'string' ? props.alt : '';
		                      return (
		                        <button
		                          type="button"
		                          className="inline-flex shrink-0"
		                          onClick={(e) => {
		                            e.stopPropagation();
		                            if (!src) return;
		                            setImagePreview({ src, alt });
		                          }}
		                          title="이미지 크게 보기"
		                        >
		                          <img
		                            className="h-24 w-24 object-cover rounded-lg border border-border bg-surface"
		                            loading="lazy"
		                            {...props}
		                            draggable={false}
		                          />
		                        </button>
		                      );
		                    },
		                    ul: ({ node, ...props }) => {
		                      void node;
		                      return <ul {...props} />;
		                    },
		                    ol: ({ node, ...props }) => {
		                      void node;
		                      return <ol {...props} />;
		                    },
		                    li: ({ node, children, className, ...props }) => {
		                      void node;
		                      const childArray = Children.toArray(children).filter((c) => c !== null && c !== undefined);
		                      const isBlankNode = (n: ReactNode): boolean => {
		                        if (n === null || n === undefined || n === false) return true;
		                        if (typeof n === 'string') return n.trim() === '';
		                        if (typeof n === 'number') return false;
		                        if (Array.isArray(n)) return n.every(isBlankNode);
		                        if (isValidElement<{ children?: ReactNode }>(n)) {
		                          if (n.type === 'br') return false;
		                          return isBlankNode(n.props.children);
		                        }
		                        return false;
		                      };
		                      const isBlank = childArray.length === 0 || childArray.every(isBlankNode);
		                      return (
		                        <li
		                          className={clsx("whitespace-normal leading-snug", className, isBlank && "md-blank")}
		                          aria-hidden={isBlank ? true : undefined}
		                          {...props}
		                        >
		                          {isBlank ? null : renderSoftBreaks(children)}
		                        </li>
		                      );
		                    },
		                    code: ({ node, className, children, ...props }) => {
		                      void node;
		                      const raw = Array.isArray(children) ? children.join('') : String(children);
		                      const isBlock = raw.includes('\n');
		                      const language = className?.match(/language-([^\s]+)/)?.[1];
			                      if (!isBlock) {
			                        return (
			                          <code
			                            className="rounded-md border border-border bg-surface px-1 py-0.5 font-mono text-[0.9em] text-text"
			                            {...props}
			                          >
			                            {children}
			                          </code>
			                        );
			                      }
			                      return <HighlightedCode code={raw} language={language} className={className} {...props} />;
			                    },
		                    pre: ({ node, ...props }) => {
		                      void node;
		                      return (
		                        <pre
		                          className="my-0 overflow-x-auto rounded-lg border border-border bg-[#0b1020] p-3 font-mono text-xs leading-relaxed text-[#d6deeb] shadow-sm ring-1 ring-white/10"
		                          {...props}
		                        />
		                      );
		                    },
		                  }}
		                >
		                  {markdownText}
		                </ReactMarkdown>
		              )}

		              {markdownAttachments.length > 0 && (
		                <div className="flex flex-row flex-nowrap items-start gap-2 overflow-x-auto">
		                  {markdownAttachments.map((a, idx) => (
		                    <div
		                      key={`${a.url}-${idx}`}
		                      className="relative group shrink-0 overflow-hidden rounded-lg border border-border bg-surface"
		                    >
		                      {a.kind === 'image' ? (
		                        <button
		                          type="button"
		                          className="block"
		                          onClick={(e) => {
		                            e.stopPropagation();
		                            setImagePreview({ src: a.url, alt: a.label });
		                          }}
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
		            </div>
		          ) : (
		            renderHighlightedText(displayValue)
		          )
		        ) : (
		          placeholder
		        )}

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
