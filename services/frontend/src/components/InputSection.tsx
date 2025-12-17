import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createTodo, createMemo, uploadFile, fetchFolders, type UploadedFile } from '@/lib/api';
import { Calendar, Check, Code, Folder as FolderIcon, Hash, Paperclip, PaperPlaneRight, X } from 'phosphor-react';
import Flatpickr from 'react-flatpickr';
import 'flatpickr/dist/themes/light.css';
import { Korean } from 'flatpickr/dist/l10n/ko';
import clsx from 'clsx';
import { FolderIcon as MaterialFolderIcon, normalizeFolderIcon } from './icons/folderIcons';
import { Input } from './ui/Input';
import { Textarea } from './ui/Textarea';
import { Button } from './ui/Button';
import { useToast } from './ui/Toast';
import type { ViewId } from '@/lib/view';

interface Props {
  currentFolderId: ViewId;
  availableTags?: string[];
  preferredTab?: 'todo' | 'memo';
}

export function InputSection({ currentFolderId, availableTags = [], preferredTab }: Props) {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const [activeTab, setActiveTab] = useState<'todo' | 'memo'>('todo');
  const [tagPickerOpen, setTagPickerOpen] = useState<{ mode: 'todo' | 'memo'; anchor: HTMLElement } | null>(null);
  const [tagInput, setTagInput] = useState('');
  const [folderPickerOpen, setFolderPickerOpen] = useState<{ mode: 'todo' | 'memo'; anchor: HTMLElement } | null>(null);
  const [folderSearch, setFolderSearch] = useState('');
  const memoTextareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { data: folders = [] } = useQuery({ queryKey: ['folders'], queryFn: fetchFolders });
  
  // Todo State
  const [todoTitle, setTodoTitle] = useState('');
  const [dueDate, setDueDate] = useState<Date | null>(null);
  const [todoTags, setTodoTags] = useState<string[]>([]);
  const [todoFolderId, setTodoFolderId] = useState<number | null>(typeof currentFolderId === 'number' ? currentFolderId : null);

  // Memo State
  const [memoContent, setMemoContent] = useState('');
  const [memoFolderId, setMemoFolderId] = useState<number | null>(typeof currentFolderId === 'number' ? currentFolderId : null);
  const [memoTags, setMemoTags] = useState<string[]>([]);
  const [memoAttachments, setMemoAttachments] = useState<UploadedFile[]>([]);
  const [imagePreview, setImagePreview] = useState<{ src: string; alt: string } | null>(null);

  const todoMutation = useMutation({
    mutationFn: createTodo,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['feed'] });
      queryClient.invalidateQueries({ queryKey: ['tags'] });
      queryClient.invalidateQueries({ queryKey: ['stats'] });
      setTodoTitle('');
      setDueDate(null);
      setTodoTags([]);
    },
    onError: () => {
      pushToast({ kind: 'error', message: '할 일 저장에 실패했어요. 다시 시도해주세요.' });
    },
  });

  const memoMutation = useMutation({
    mutationFn: createMemo,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['feed'] });
      queryClient.invalidateQueries({ queryKey: ['tags'] });
      queryClient.invalidateQueries({ queryKey: ['stats'] });
      setMemoContent('');
      setMemoTags([]);
      setMemoAttachments([]);
      setImagePreview(null);
    },
    onError: () => {
      pushToast({ kind: 'error', message: '메모 저장에 실패했어요. 다시 시도해주세요.' });
    },
  });

  const extractTags = (text: string) => {
    const tags: string[] = [];
    const cleanText = text.replace(/#([\w가-힣]+)/g, (_match, tag) => {
      tags.push(tag);
      return '';
    }).trim();
    return { cleanText: cleanText || text, tags };
  };

  const handleTodoSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!todoTitle.trim()) return;

    const { cleanText, tags } = extractTags(todoTitle);
    const mergedTags = Array.from(new Set([...tags, ...todoTags]));
    
    todoMutation.mutate({
      title: cleanText,
      folder_id: todoFolderId,
      due_at: dueDate ? dueDate.toISOString() : null,
      tags: mergedTags
    });
  };

  const handleMemoSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!memoContent.trim() && memoAttachments.length === 0) return;

    const trimmed = memoContent.trim();
    const lines = trimmed ? trimmed.split('\n') : [];
    let title = lines[0].trim().substring(0, 47);
    if (!title) title = "메모";

    const { tags } = extractTags(memoContent);
    const mergedTags = Array.from(new Set([...tags, ...memoTags]));

    const attachmentMarkdown = memoAttachments
      .map((f) => (f.content_type.startsWith('image/') ? `![](${f.url})` : `[${f.filename}](${f.url})`))
      .join('\n\n');

    const finalContent = attachmentMarkdown
      ? [memoContent.trimEnd(), attachmentMarkdown].filter(Boolean).join('\n\n') + '\n'
      : memoContent;
    
    memoMutation.mutate({
      title,
      content: finalContent,
      folder_id: memoFolderId,
      tags: mergedTags
    });
  };

  const currentTags = activeTab === 'todo' ? todoTags : memoTags;
  const setCurrentTags = (tags: string[]) => {
    if (activeTab === 'todo') setTodoTags(tags);
    else setMemoTags(tags);
  };

  const toggleTag = (tag: string) => {
    const clean = tag.trim().replace(/^#/, '');
    if (!clean) return;
    setCurrentTags(currentTags.includes(clean) ? currentTags.filter(t => t !== clean) : [...currentTags, clean]);
  };

  const addTagFromInput = () => {
    const clean = tagInput.trim().replace(/^#/, '');
    if (!clean) return;
    if (!currentTags.includes(clean)) setCurrentTags([...currentTags, clean]);
    setTagInput('');
  };

  useEffect(() => {
    if (!preferredTab) return;
    setActiveTab(preferredTab);
    setTagPickerOpen(null);
    setFolderPickerOpen(null);
  }, [preferredTab]);

  useEffect(() => {
    setTodoFolderId(typeof currentFolderId === 'number' ? currentFolderId : null);
    setMemoFolderId(typeof currentFolderId === 'number' ? currentFolderId : null);
  }, [currentFolderId]);

  useEffect(() => {
    if (!tagPickerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setTagPickerOpen(null);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [tagPickerOpen]);

  useEffect(() => {
    if (!folderPickerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFolderPickerOpen(null);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [folderPickerOpen]);

  const insertIntoMemo = (text: string, cursorOffset?: number) => {
    const textarea = memoTextareaRef.current;
    if (!textarea) {
      setMemoContent(prev => `${prev}${text}`);
      return;
    }

    const start = textarea.selectionStart ?? memoContent.length;
    const end = textarea.selectionEnd ?? memoContent.length;

    setMemoContent(prev => `${prev.slice(0, start)}${text}${prev.slice(end)}`);
    requestAnimationFrame(() => {
      textarea.focus();
      const pos = start + (cursorOffset ?? text.length);
      textarea.setSelectionRange(pos, pos);
    });
  };

  const handleInsertCodeBlock = () => {
    const block = `\n\`\`\`\n\n\`\`\`\n`;
    insertIntoMemo(block, 5);
  };

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

      for (const file of files) {
        try {
          const uploaded = await uploadFile(file);
          setMemoAttachments((prev) => [...prev, uploaded]);
        } catch {
          pushToast({ kind: 'error', message: `업로드 실패: ${file.name}` });
        }
      }
    };

  const resolveFolderById = (id: number | null) => (id === null ? null : folders.find((f) => f.id === id) ?? null);
  const getFolderIconKey = (folder: { icon: string | null } | null) => normalizeFolderIcon(folder?.icon);
  const getFolderColor = (folder: { color_var: string | null } | null) => (folder?.color_var ? `var(${folder.color_var})` : null);
  const selectedTodoFolder = resolveFolderById(todoFolderId);
  const selectedMemoFolder = resolveFolderById(memoFolderId);

  return (
    <div className="bg-background border border-border rounded-lg shadow-sm">
      <div className="flex border-b border-border bg-surface">
        <button
          className={clsx(
            "flex-1 py-2 text-xs sm:text-sm font-medium text-center transition-colors",
            activeTab === 'todo'
              ? "bg-background text-primary border-b-2 border-primary -mb-[1px]"
              : "text-text-muted hover:text-text"
          )}
          onClick={() => {
            setActiveTab('todo');
            setTagPickerOpen(null);
            setFolderPickerOpen(null);
          }}
        >
          할 일 (Todo)
        </button>
        <button
          className={clsx(
            "flex-1 py-2 text-xs sm:text-sm font-medium text-center transition-colors",
            activeTab === 'memo'
              ? "bg-background text-primary border-b-2 border-primary -mb-[1px]"
              : "text-text-muted hover:text-text"
          )}
          onClick={() => {
            setActiveTab('memo');
            setTagPickerOpen(null);
            setFolderPickerOpen(null);
          }}
        >
          메모 (Memo)
        </button>
      </div>

      <div className="p-3 sm:p-4">
        {activeTab === 'todo' ? (
          <form onSubmit={handleTodoSubmit} className="space-y-2">
            <div className="rounded-xl border border-border bg-background px-3 py-2">
              <Input
                placeholder="무엇을 하고 싶으신가요? (예: #긴급 미팅 준비)"
                className="text-sm sm:text-base font-medium border-0 bg-transparent focus-visible:ring-0 px-0 py-0 h-auto shadow-none placeholder:text-gray-300"
                value={todoTitle}
                onChange={(e) => setTodoTitle(e.target.value)}
                autoFocus
              />

              <div className="mt-2 flex items-center justify-between gap-2 border-t border-border/60 pt-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    className={clsx(
                      "inline-flex items-center gap-1.5 px-2 py-1 rounded-full text-xs font-medium transition-colors border",
                      todoTags.length > 0
                        ? "bg-primary/10 text-primary border-primary/20 hover:bg-primary/15"
                        : "bg-surface text-text-secondary border-border hover:bg-border"
                    )}
                    onClick={(e) => {
                      setTagPickerOpen(tagPickerOpen?.mode === 'todo' ? null : { mode: 'todo', anchor: e.currentTarget });
                      setFolderPickerOpen(null);
                    }}
                    title="태그"
                  >
                    <Hash size={14} />
                    {todoTags.length > 0 ? `태그 ${todoTags.length}` : "태그"}
                  </button>

                  <button
                    type="button"
                    className={clsx(
                      "inline-flex items-center gap-1.5 px-2 py-1 rounded-full text-xs font-medium transition-colors border",
                      "bg-surface text-text-secondary border-border hover:bg-border"
                    )}
                    onClick={(e) => {
                      setFolderPickerOpen(
                        folderPickerOpen?.mode === 'todo' ? null : { mode: 'todo', anchor: e.currentTarget }
                      );
                      setTagPickerOpen(null);
                      setFolderSearch('');
                    }}
                    title="폴더"
                  >
                    {selectedTodoFolder ? (
                      <>
                        {(() => {
                          const color = getFolderColor(selectedTodoFolder);
                          return (
                            <>
                              <span
                                className="inline-flex items-center justify-center w-4 h-4 flex-shrink-0"
                                style={color ? { color } : undefined}
                                aria-hidden="true"
                              >
                                <MaterialFolderIcon icon={getFolderIconKey(selectedTodoFolder)} size={16} />
                              </span>
                              <span className="truncate max-w-[10rem]" style={color ? { color } : undefined}>
                                {selectedTodoFolder.name}
                              </span>
                            </>
                          );
                        })()}
                      </>
                    ) : (
                      <>
                        <FolderIcon size={14} />
                        <span>미분류</span>
                      </>
                    )}
                  </button>

                  <div className="relative flex items-center">
                    <Flatpickr
                      value={dueDate ? [dueDate] : undefined}
                      onChange={([date]) => setDueDate(date)}
                      options={{ locale: Korean, disableMobile: true }}
                      render={(_props, ref) => (
                        <button
                          type="button"
                          ref={ref}
                          className={clsx(
                            "inline-flex items-center gap-1.5 px-2 py-1 rounded-full text-xs font-medium transition-colors border",
                            dueDate
                              ? "bg-primary/10 text-primary border-primary/20 hover:bg-primary/15"
                              : "bg-surface text-text-secondary border-border hover:bg-border"
                          )}
                          title="날짜"
                        >
                          <Calendar size={14} weight="bold" />
                          {dueDate ? dueDate.toLocaleDateString() : "날짜"}
                        </button>
                      )}
                    />
                    {dueDate && (
                      <button
                        type="button"
                        className="ml-1 inline-flex items-center justify-center h-6 w-6 rounded-full text-text-tertiary hover:text-text hover:bg-surface transition-colors"
                        onClick={() => setDueDate(null)}
                        title="날짜 제거"
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>

                  {todoTags.length > 0 && (
                    <div className="flex items-center gap-1 flex-wrap">
                      {todoTags.map(tag => (
                        <button
                          key={tag}
                          type="button"
                        onClick={() => toggleTag(tag)}
                        className="px-2 py-1 rounded-md text-xs bg-surface text-text-secondary hover:bg-border transition-colors"
                        title="클릭하여 제거"
                      >
                          {tag}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <Button
                  type="submit"
                  disabled={!todoTitle.trim()}
                  variant="primary"
                  size="sm"
                  className="gap-2 flex-shrink-0"
                >
                  추가 <PaperPlaneRight weight="bold" />
                </Button>
              </div>
            </div>
          </form>
        ) : (
          <form onSubmit={handleMemoSubmit} className="space-y-3">
             <Textarea
                placeholder="메모를 입력하세요..."
                className="text-sm sm:text-base border-0 focus-visible:ring-0 px-0 shadow-none placeholder:text-gray-300 min-h-[84px] sm:min-h-[100px]"
                minRows={2}
                value={memoContent}
                onChange={(e) => setMemoContent(e.target.value)}
                autoFocus
                ref={memoTextareaRef}
              />
	             {memoAttachments.length > 0 && (
	               <div className="flex flex-row flex-nowrap items-start gap-2 overflow-x-auto">
	                 {memoAttachments.map((f, idx) => {
	                   const isImage = f.content_type.startsWith('image/');
	                   return (
	                 <div key={`${f.url}-${idx}`} className="relative group shrink-0">
	                   {isImage ? (
	                      <button
	                        type="button"
                        className="block"
                        onClick={() => setImagePreview({ src: f.url, alt: f.filename })}
                        title="이미지 크게 보기"
                      >
                        <img
                          src={f.url}
                          alt={f.filename}
                          className="h-24 w-24 object-cover rounded-md border border-border bg-surface"
                          loading="lazy"
                          draggable={false}
                        />
                      </button>
                     ) : (
                       <a
                         href={f.url}
                           target="_blank"
                           rel="noreferrer"
                           className="inline-flex items-center gap-2 max-w-[16rem] px-3 py-2 rounded-md border border-border bg-surface text-sm text-text-secondary hover:bg-border hover:text-text transition-colors"
                           title={f.filename}
                         >
                           <Paperclip size={16} />
                           <span className="truncate">{f.filename}</span>
                         </a>
                       )}
                       <button
                         type="button"
                         className="absolute -top-2 -right-2 h-6 w-6 rounded-full border border-border bg-background text-text-tertiary shadow-sm opacity-0 group-hover:opacity-100 hover:text-text hover:bg-surface transition-all"
                         onClick={() => setMemoAttachments((prev) => prev.filter((_, i) => i !== idx))}
                         title="첨부 제거"
                       >
                         <X size={12} className="mx-auto" />
                       </button>
                     </div>
                   );
                 })}
               </div>
             )}
             <div className="flex items-center justify-between pt-1.5 border-t border-dashed border-border">
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="relative">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      onClick={(e) => {
                        setTagPickerOpen(
                          tagPickerOpen?.mode === 'memo' ? null : { mode: 'memo', anchor: e.currentTarget }
                        );
                        setFolderPickerOpen(null);
                      }}
                      title="태그"
                    >
                      <Hash size={16} />
                    </Button>
                  </div>

                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    onClick={handleInsertCodeBlock}
                    title="코드 블록"
                  >
                    <Code size={16} />
                  </Button>

                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    onClick={() => fileInputRef.current?.click()}
                    title="파일 업로드"
                  >
                    <Paperclip size={16} />
                  </Button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    className="hidden"
                    multiple
                    onChange={handleFilesSelected}
                  />

                  {memoTags.length > 0 && (
                    <div className="flex items-center gap-1 flex-wrap">
                      {memoTags.map(tag => (
                        <button
                          key={tag}
                          type="button"
                        onClick={() => toggleTag(tag)}
                        className="px-2 py-1 rounded-md text-xs bg-surface text-text-secondary hover:bg-border transition-colors"
                        title="클릭하여 제거"
                      >
                          {tag}
                        </button>
                      ))}
                    </div>
                  )}

                  <button
                    type="button"
                    className={clsx(
                      "inline-flex items-center gap-1.5 px-2 py-1 rounded-full text-xs font-medium transition-colors border",
                      "bg-surface text-text-secondary border-border hover:bg-border"
                    )}
                    onClick={(e) => {
                      setFolderPickerOpen(
                        folderPickerOpen?.mode === 'memo' ? null : { mode: 'memo', anchor: e.currentTarget }
                      );
                      setTagPickerOpen(null);
                      setFolderSearch('');
                    }}
                    title="폴더"
                  >
                    {selectedMemoFolder ? (
                      <>
                        {(() => {
                          const color = getFolderColor(selectedMemoFolder);
                          return (
                            <>
                              <span
                                className="inline-flex items-center justify-center w-4 h-4 flex-shrink-0"
                                style={color ? { color } : undefined}
                                aria-hidden="true"
                              >
                                <MaterialFolderIcon icon={getFolderIconKey(selectedMemoFolder)} size={16} />
                              </span>
                              <span className="truncate max-w-[10rem]" style={color ? { color } : undefined}>
                                {selectedMemoFolder.name}
                              </span>
                            </>
                          );
                        })()}
                      </>
                    ) : (
                      <>
                        <FolderIcon size={14} />
                        <span>미분류</span>
                      </>
                    )}
                  </button>
                </div>
                <Button 
                  type="submit" 
                  disabled={!memoContent.trim() && memoAttachments.length === 0}
                  variant="primary"
                  size="sm"
                  className="gap-2"
                >
                  작성 <PaperPlaneRight weight="bold" />
                </Button>
             </div>
          </form>
        )}
      </div>

      {tagPickerOpen && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setTagPickerOpen(null)} />
          <div
            className="fixed z-50 w-72 rounded-lg border border-border bg-background shadow-lg p-3"
            style={{
              top: (() => {
                const rect = tagPickerOpen.anchor.getBoundingClientRect();
                const approxHeight = 260;
                const preferred = rect.bottom + 8;
                if (preferred + approxHeight > window.innerHeight) return Math.max(8, rect.top - approxHeight - 8);
                return Math.max(8, preferred);
              })(),
              left: (() => {
                const rect = tagPickerOpen.anchor.getBoundingClientRect();
                const width = 288;
                return Math.min(Math.max(8, rect.left), window.innerWidth - width - 8);
              })(),
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 mb-2">
              <Input
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addTagFromInput();
                  }
                }}
                placeholder="태그 입력"
                className="h-8 text-xs"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                onClick={() => setTagPickerOpen(null)}
                title="닫기"
              >
                <X size={16} />
              </Button>
            </div>

            <div className="max-h-[40vh] overflow-auto -mx-2 px-2 pb-1">
              {(() => {
                const q = tagInput.trim().replace(/^#/, '');
                const qLower = q.toLowerCase();
                const filtered = q
                  ? availableTags.filter((t) => t.toLowerCase().includes(qLower))
                  : availableTags;
                const exactExists = !!q && availableTags.some((t) => t.toLowerCase() === qLower);
                const showAdd = !!q && !currentTags.includes(q) && !exactExists;

                return (
                  <div className="space-y-1">
                    {showAdd && (
                      <button
                        type="button"
                        onClick={addTagFromInput}
                        className="w-full flex items-center gap-2 px-2 py-2 rounded-md text-xs border border-border bg-surface hover:bg-border transition-colors"
                        title="새 태그 추가"
                      >
                        <span className="inline-flex items-center justify-center h-5 w-5 rounded-md bg-primary/10 text-primary">
                          +
                        </span>
                        <span className="truncate">{q} 추가</span>
                      </button>
                    )}

                    {filtered.length === 0 ? (
                      <div className="px-2 py-2 text-xs text-text-tertiary">태그가 없습니다.</div>
                    ) : (
                      filtered.map((tag) => {
                        const selected = currentTags.includes(tag);
                        return (
                          <button
                            key={tag}
                            type="button"
                            onClick={() => toggleTag(tag)}
                            className={clsx(
                              "w-full flex items-center gap-2 px-2 py-2 rounded-md text-xs border transition-colors",
                              selected
                                ? "bg-primary/10 border-primary/20 text-primary"
                                : "bg-background border-border text-text-secondary hover:bg-surface"
                            )}
                          >
                            <span
                              className={clsx(
                                "inline-flex items-center justify-center h-5 w-5 rounded-md border",
                                selected ? "border-primary/30 bg-primary/10" : "border-border bg-surface"
                              )}
                            >
                              {selected && <Check size={14} weight="bold" />}
                            </span>
                            <span className="truncate">{tag}</span>
                          </button>
                        );
                      })
                    )}
                  </div>
                );
              })()}
            </div>
          </div>
        </>
      )}

      {folderPickerOpen && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setFolderPickerOpen(null)} />
          <div
            className="fixed z-50 w-72 rounded-lg border border-border bg-background shadow-lg p-3"
            style={{
              top: (() => {
                const rect = folderPickerOpen.anchor.getBoundingClientRect();
                const approxHeight = 320;
                const preferred = rect.bottom + 8;
                if (preferred + approxHeight > window.innerHeight) return Math.max(8, rect.top - approxHeight - 8);
                return Math.max(8, preferred);
              })(),
              left: (() => {
                const rect = folderPickerOpen.anchor.getBoundingClientRect();
                const width = 288;
                return Math.min(Math.max(8, rect.left), window.innerWidth - width - 8);
              })(),
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 mb-2">
              <Input
                value={folderSearch}
                onChange={(e) => setFolderSearch(e.target.value)}
                placeholder="폴더 검색"
                className="h-8 text-xs"
                autoFocus
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                onClick={() => setFolderPickerOpen(null)}
                title="닫기"
              >
                <X size={16} />
              </Button>
            </div>

            <div className="max-h-[45vh] overflow-auto -mx-2 px-2 pb-1">
              {(() => {
                const mode = folderPickerOpen.mode;
                const selectedId = mode === 'todo' ? todoFolderId : memoFolderId;
                const setSelected = (id: number | null) => {
                  if (mode === 'todo') setTodoFolderId(id);
                  else setMemoFolderId(id);
                  setFolderPickerOpen(null);
                };
                const q = folderSearch.trim().toLowerCase();
                const filtered = q ? folders.filter((f) => f.name.toLowerCase().includes(q)) : folders;
                return (
                  <div className="space-y-1">
                    <button
                      type="button"
                      onClick={() => setSelected(null)}
                      className={clsx(
                        "w-full flex items-center gap-2 px-2 py-2 rounded-md text-xs border transition-colors",
                        selectedId === null
                          ? "bg-primary/10 border-primary/20 text-primary"
                          : "bg-background border-border text-text-secondary hover:bg-surface"
                      )}
                    >
                      <span
                        className={clsx(
                          "inline-flex items-center justify-center h-5 w-5 rounded-md border",
                          selectedId === null ? "border-primary/30 bg-primary/10" : "border-border bg-surface"
                        )}
                      >
                        {selectedId === null && <Check size={14} weight="bold" />}
                      </span>
                      <span className="truncate">미분류</span>
                    </button>

	                    {filtered.map((f) => {
	                      const selected = selectedId === f.id;
	                      const color = getFolderColor(f);
	                      const icon = getFolderIconKey(f);
	                      return (
	                        <button
	                          key={f.id}
	                          type="button"
                          onClick={() => setSelected(f.id)}
                          className={clsx(
                            "w-full flex items-center gap-2 px-2 py-2 rounded-md text-xs border transition-colors",
                            selected
                              ? "bg-primary/10 border-primary/20 text-primary"
                              : "bg-background border-border text-text-secondary hover:bg-surface"
                          )}
                        >
                          <span
                            className={clsx(
                              "inline-flex items-center justify-center h-5 w-5 rounded-md border",
                              selected ? "border-primary/30 bg-primary/10" : "border-border bg-surface"
                            )}
	                          >
	                            {selected && <Check size={14} weight="bold" />}
	                          </span>
	                          <span
	                            className="inline-flex items-center justify-center w-6 h-6 flex-shrink-0"
	                            style={color ? { color } : undefined}
	                            aria-hidden="true"
	                          >
	                            <MaterialFolderIcon icon={icon} size={18} />
	                          </span>
	                          <span className="truncate" style={color ? { color } : undefined}>
	                            {f.name}
	                          </span>
	                        </button>
	                      );
	                    })}
                  </div>
                );
              })()}
            </div>
          </div>
        </>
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
