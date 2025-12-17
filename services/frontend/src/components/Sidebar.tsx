import { useEffect, useState, type ReactNode } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { fetchFolders, createFolder, fetchTags, deleteTag, setTagConfig, updateFolder, deleteFolder, fetchStats, type Folder } from '@/lib/api';
import { ArchiveBox, Calendar, CalendarCheck, CaretDoubleLeft, CaretDoubleRight, Clock, DotsThreeVertical, Hash, Plus, List, Question, Trash, X } from 'phosphor-react';
import clsx from 'clsx';
import { Button } from './ui/Button';
import { Input } from './ui/Input';
import { Modal } from './ui/Modal';
import type { ViewId } from '@/lib/view';
import { tagNameFromView } from '@/lib/view';
import { TagColorPicker } from './TagColorPicker';
import { FolderIcon, FOLDER_ICON_OPTIONS, normalizeFolderIcon } from './icons/folderIcons';

interface SidebarProps {
  currentFolderId: ViewId;
  onSelectFolder: (id: ViewId) => void;
}

export function Sidebar({ currentFolderId, onSelectFolder }: SidebarProps) {
  const queryClient = useQueryClient();
  const [isCreating, setIsCreating] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [folderEditOpen, setFolderEditOpen] = useState<{ folderId: number; anchor: HTMLElement } | null>(null);
  const [folderEditName, setFolderEditName] = useState('');
  const [folderDeleteTarget, setFolderDeleteTarget] = useState<Folder | null>(null);
  const [tagDeleteTarget, setTagDeleteTarget] = useState<string | null>(null);
  const [tagPickerOpen, setTagPickerOpen] = useState<{ tag: string; anchor: HTMLElement } | null>(null);
  const [userCollapsed, setUserCollapsed] = useState(() => {
    try {
      return localStorage.getItem('homeTodoMemoSidebarCollapsed') === '1';
    } catch {
      return false;
    }
  });
  const [isMobile, setIsMobile] = useState(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia('(max-width: 768px)').matches;
  });

  const collapsed = isMobile ? true : userCollapsed;

  const { data: folders = [] } = useQuery({
    queryKey: ['folders'],
    queryFn: fetchFolders,
  });

  const { data: stats } = useQuery({
    queryKey: ['stats'],
    queryFn: fetchStats,
    staleTime: 10_000,
  });

  const { data: tags = [] } = useQuery({
    queryKey: ['tags'],
    queryFn: () => fetchTags(),
  });

  const createFolderMutation = useMutation({
    mutationFn: createFolder,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey:['folders'] });
      setIsCreating(false);
      setNewFolderName('');
    },
  });

  const updateFolderMutation = useMutation({
    mutationFn: ({ id, patch }: { id: number; patch: Partial<Pick<Folder, 'name' | 'color_var' | 'icon'>> }) =>
      updateFolder(id, patch),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['folders'] });
    },
  });

  const deleteFolderMutation = useMutation({
    mutationFn: deleteFolder,
    onSuccess: (_data, folderId) => {
      queryClient.invalidateQueries({ queryKey: ['folders'] });
      queryClient.invalidateQueries({ queryKey: ['feed'] });
      queryClient.invalidateQueries({ queryKey: ['stats'] });
      if (typeof currentFolderId === 'number' && currentFolderId === folderId) onSelectFolder('all');
      setFolderDeleteTarget(null);
    },
  });

  const deleteTagMutation = useMutation({
    mutationFn: deleteTag,
    onSuccess: (_data, tagName) => {
      queryClient.invalidateQueries({ queryKey: ['tags'] });
      queryClient.invalidateQueries({ queryKey: ['tagConfigs'] });
      queryClient.invalidateQueries({ queryKey: ['feed'] });
      const currentTag = tagNameFromView(currentFolderId);
      if (currentTag && currentTag === tagName) onSelectFolder('all');
      setTagDeleteTarget(null);
    },
  });

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    createFolderMutation.mutate(newFolderName);
  };

  const getHashColor = (tagName: string) => {
    let hash = 0;
    for (let i = 0; i < tagName.length; i++) {
      hash = tagName.charCodeAt(i) + ((hash << 5) - hash);
    }
    const index = Math.abs(hash % 10);
    return `var(--tag-${index})`;
  };

  const getFolderColor = (folder: Folder) => (folder.color_var ? `var(${folder.color_var})` : null);
  const getFolderIconKey = (folder: Folder) => normalizeFolderIcon(folder.icon);

  useEffect(() => {
    if (!folderEditOpen) return;
    const current = folders.find((f) => f.id === folderEditOpen.folderId);
    if (!current) return;
    setFolderEditName(current.name);
  }, [folderEditOpen, folders]);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 768px)');
    const apply = () => setIsMobile(mq.matches);
    apply();
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', apply);
      return () => mq.removeEventListener('change', apply);
    }
    mq.addListener(apply);
    return () => mq.removeListener(apply);
  }, []);

  return (
    <aside
      className={clsx("bg-sidebar border-r border-border flex flex-col h-full", collapsed ? "w-16" : "w-64")}
      onContextMenu={(e) => e.preventDefault()}
      onDragStart={(e) => e.preventDefault()}
    >
      <div
        className={clsx(
          "relative h-16 flex items-center justify-center border-b border-border",
          collapsed ? "px-2" : "px-4"
        )}
      >
        <div className={clsx("flex items-center justify-center gap-2", collapsed ? "" : "")}>
          <img
            src="/goorm.svg"
            alt=""
            className={clsx("shrink-0", collapsed ? "h-8 w-8" : "h-7 w-7")}
            draggable={false}
          />
          {!collapsed ? (
            <h1 className="font-bold tracking-tight text-primary truncate text-xl leading-none">goorm</h1>
          ) : (
            <span className="sr-only">goorm</span>
          )}
        </div>

        {!isMobile && (
          <Button
            size="icon"
            variant="ghost"
            className={clsx(
              "absolute right-2 top-1/2 -translate-y-1/2",
              collapsed ? "h-7 w-7" : "h-8 w-8"
            )}
            onClick={() => {
              setUserCollapsed((prev) => {
                const next = !prev;
                try {
                  localStorage.setItem('homeTodoMemoSidebarCollapsed', next ? '1' : '0');
                } catch {
                  // ignore
                }
                return next;
              });
            }}
            title={collapsed ? "사이드바 펼치기" : "사이드바 접기"}
          >
            {collapsed ? <CaretDoubleRight size={18} /> : <CaretDoubleLeft size={18} />}
          </Button>
        )}
      </div>

      <div className={clsx(collapsed ? "p-3" : "p-6")}>
        
		        <div className="space-y-1">
	          <SidebarItem 
		            icon={<List size={20} />} 
	            label="전체 보기" 
	            isActive={currentFolderId === 'all'}
	            onClick={() => onSelectFolder('all')}
              count={stats?.all}
	            collapsed={collapsed}
	          />
	          <SidebarItem 
	            icon={<CalendarCheck size={20} />} 
	            label="오늘 할 일" 
	            isActive={currentFolderId === 'today'}
	            onClick={() => onSelectFolder('today')}
              count={stats?.today}
	            collapsed={collapsed}
	          />
	          <SidebarItem 
	            icon={<Calendar size={20} />} 
	            label="일주일" 
	            isActive={currentFolderId === 'week'}
	            onClick={() => onSelectFolder('week')}
              count={stats?.week}
	            collapsed={collapsed}
	          />
	          <SidebarItem 
	            icon={<Clock size={20} />} 
	            label="지난 할 일" 
	            isActive={currentFolderId === 'past'}
	            onClick={() => onSelectFolder('past')}
              count={stats?.past}
	            collapsed={collapsed}
	          />
	          <SidebarItem 
	            icon={<Question size={20} />} 
	            label="미분류" 
	            isActive={currentFolderId === 'uncategorized'}
            onClick={() => onSelectFolder('uncategorized')}
            count={stats?.uncategorized}
            collapsed={collapsed}
          />
          <SidebarItem 
            icon={<ArchiveBox size={20} />} 
            label="보관함" 
            isActive={currentFolderId === 'archived'}
            onClick={() => onSelectFolder('archived')}
            count={stats?.archived}
            collapsed={collapsed}
          />
          <SidebarItem 
            icon={<Trash size={20} />} 
            label="휴지통" 
            isActive={currentFolderId === 'trash'}
            onClick={() => onSelectFolder('trash')}
            count={stats?.trash}
            collapsed={collapsed}
          />
        </div>

	        <div className="mt-8">
	          {!collapsed && (
	            <div className="flex items-center justify-between mb-2 px-3">
	              <span className="text-xs font-semibold text-text-tertiary uppercase tracking-wider">Folders</span>
	              <Button size="icon" variant="ghost" className="h-6 w-6" onClick={() => setIsCreating(!isCreating)}>
	                <Plus weight="bold" />
	              </Button>
	            </div>
	          )}
	          
	          {!collapsed && isCreating && (
	            <form onSubmit={handleCreateSubmit} className="px-3 mb-2 flex gap-2">
	              <Input
	                 autoFocus
	                 value={newFolderName}
	                 onChange={(e) => setNewFolderName(e.target.value)}
	                 placeholder="새 폴더"
	                 className="h-8 text-xs"
	              />
	            </form>
	          )}

		          <div className="space-y-0.5">
		             {folders.map((folder) => {
		               const isActive = currentFolderId === folder.id;
		               const color = getFolderColor(folder);
		               const icon = getFolderIconKey(folder);
		               return (
		                 <div key={folder.id} className="relative group">
		                   <button
		                     type="button"
		                     onClick={() => onSelectFolder(folder.id)}
		                     title={folder.name}
		                     className={clsx(
		                       'relative w-full flex items-center rounded-md text-sm font-medium transition-colors',
		                       collapsed ? 'justify-center px-2 py-2' : 'gap-3 px-3 py-2',
		                       isActive ? 'text-text-primary' : 'text-text-secondary hover:bg-border hover:text-text-primary'
		                     )}
		                   >
	                     {isActive && (
	                       <span
	                         className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-primary"
	                         style={color ? { backgroundColor: color } : undefined}
	                       />
	                     )}
		                     <span
		                       className={clsx(
		                         "inline-flex items-center justify-center flex-shrink-0",
		                         collapsed ? "w-6 h-6" : "w-7 h-7",
		                         isActive && !color ? "text-primary" : ""
		                       )}
		                       style={color ? { color } : undefined}
		                     >
		                       <FolderIcon icon={icon} size={18} />
		                     </span>
		                     {!collapsed && (
		                       <>
		                         <span className="flex-1 text-left truncate" style={color ? { color } : undefined}>
		                           {folder.name}
		                         </span>
		                         <Button
		                           type="button"
		                           size="icon"
		                           variant="ghost"
	                           className="h-7 w-7 opacity-0 group-hover:opacity-100"
	                           onClick={(e) => {
	                             e.stopPropagation();
	                             setFolderEditOpen({ folderId: folder.id, anchor: e.currentTarget });
	                           }}
	                           title="폴더 설정"
	                         >
	                           <DotsThreeVertical size={16} />
	                         </Button>
	                       </>
	                     )}
	                   </button>
	                 </div>
	               );
	             })}
	          </div>
	        </div>

        <div className="mt-8">
          {!collapsed && (
            <div className="flex items-center justify-between mb-2 px-3">
              <span className="text-xs font-semibold text-text-tertiary uppercase tracking-wider">Tags</span>
            </div>
          )}

          {tags.length === 0 ? (
            !collapsed ? <div className="px-3 py-2 text-xs text-text-tertiary">아직 태그가 없습니다.</div> : null
          ) : (
            <div className="space-y-0.5">
              {tags.map((t) => {
                const color = t.color_var ? `var(${t.color_var})` : getHashColor(t.tag_name);
                const isActive = currentFolderId === (`tag:${t.tag_name}` as const);
                return (
                  <div key={t.tag_name} className="relative group">
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => onSelectFolder(`tag:${t.tag_name}`)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') onSelectFolder(`tag:${t.tag_name}`);
                      }}
                      className={clsx(
                        'w-full flex items-center rounded-md text-sm font-medium transition-colors',
                        collapsed ? 'justify-center px-2 py-2' : 'gap-3 px-3 py-2',
                        isActive ? 'bg-primary/10 text-text-primary' : 'text-text-secondary hover:bg-border hover:text-text-primary'
                      )}
                      title={t.tag_name}
                    >
                      <button
                        type="button"
                        className={clsx(
                          "inline-flex items-center justify-center flex-shrink-0",
                          collapsed ? "w-7 h-7" : "w-6 h-6"
                        )}
                        style={{ color }}
                        onClick={(e) => {
                          if (collapsed) return;
                          e.stopPropagation();
                          setTagPickerOpen({ tag: t.tag_name, anchor: e.currentTarget });
                        }}
                        title={collapsed ? t.tag_name : "태그 색상"}
                      >
                        <Hash size={18} />
                      </button>
                      {!collapsed && (
                        <>
                          <span className="flex-1 text-left truncate" style={{ color }}>
                            {t.tag_name}
                          </span>
                          <span className="text-xs text-text-tertiary tabular-nums">{t.total_count}</span>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7 opacity-0 group-hover:opacity-100"
                            onClick={(e) => {
                              e.stopPropagation();
                              setTagDeleteTarget(t.tag_name);
                            }}
                            title="태그 삭제"
                          >
                            <Trash size={16} />
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

	      {folderEditOpen &&
	        (() => {
	          const folder = folders.find((f) => f.id === folderEditOpen.folderId);
	          if (!folder) return null;
	          const selectedColor = folder.color_var;
	          const selectedIcon = getFolderIconKey(folder);
          const rect = folderEditOpen.anchor.getBoundingClientRect();
          const approxWidth = 320;
          const approxHeight = 360;
          const preferredTop = rect.bottom + 8;
          const preferredLeft = rect.left;
          const top =
            preferredTop + approxHeight > window.innerHeight
              ? Math.max(8, rect.top - approxHeight - 8)
              : Math.max(8, preferredTop);
          const left = Math.min(Math.max(8, preferredLeft), window.innerWidth - approxWidth - 8);

          const saveName = () => {
            const next = folderEditName.trim();
            if (!next) {
              setFolderEditName(folder.name);
              return;
            }
            if (next !== folder.name) updateFolderMutation.mutate({ id: folder.id, patch: { name: next } });
          };

          return (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setFolderEditOpen(null)} />
              <div
                className="fixed z-50 w-80 rounded-lg border border-border bg-background shadow-lg p-3"
                style={{ top, left }}
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between mb-2">
                  <div className="text-xs font-semibold text-text-tertiary">폴더 설정</div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    onClick={() => setFolderEditOpen(null)}
                    title="닫기"
                  >
                    <X size={16} />
                  </Button>
                </div>

	                <div className="flex items-center gap-2 mb-3">
	                  <div
	                    className="inline-flex items-center justify-center w-10 h-10 rounded-lg border border-border bg-surface flex-shrink-0"
	                    title="미리보기"
	                    style={selectedColor ? { color: `var(${selectedColor})` } : undefined}
	                  >
	                    <FolderIcon icon={selectedIcon} size={22} />
	                  </div>
	                  <Input
	                    value={folderEditName}
                    onChange={(e) => setFolderEditName(e.target.value)}
                    onBlur={saveName}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        e.currentTarget.blur();
                      }
                      if (e.key === 'Escape') setFolderEditOpen(null);
                    }}
                    className="h-10"
                    placeholder="폴더 이름"
                  />
                </div>

	                <div className="mb-3">
	                  <div className="text-xs font-semibold text-text-tertiary mb-2">아이콘</div>
	                  <div className="grid grid-cols-8 gap-1">
	                    {FOLDER_ICON_OPTIONS.map((ico) => {
	                      const selected = selectedIcon === ico;
                      return (
                        <button
                          key={ico}
                          type="button"
                          className={clsx(
                            "h-9 w-9 rounded-md border flex items-center justify-center transition-colors",
                            selected
                              ? "border-primary/30 bg-primary/10"
                              : "border-border bg-surface hover:bg-border"
	                          )}
	                          onClick={() => updateFolderMutation.mutate({ id: folder.id, patch: { icon: ico } })}
	                          title={ico}
	                        >
	                          <span style={selectedColor ? { color: `var(${selectedColor})` } : undefined}>
	                            <FolderIcon icon={ico} size={18} />
	                          </span>
	                        </button>
	                      );
	                    })}
	                  </div>
	                </div>

                <div>
                  <div className="text-xs font-semibold text-text-tertiary mb-2">색상</div>
                  <div className="grid grid-cols-6 gap-2">
                    <button
                      type="button"
                      className={clsx(
                        "h-8 w-8 rounded-full border transition-transform hover:scale-110",
                        selectedColor === null ? "border-primary ring-2 ring-primary/30" : "border-border"
                      )}
                      style={{ background: 'linear-gradient(135deg, rgb(var(--color-border)), rgb(var(--color-surface)))' }}
                      onClick={() => updateFolderMutation.mutate({ id: folder.id, patch: { color_var: null } })}
                      title="색상 없음"
                    />
                    {FOLDER_COLOR_OPTIONS.map((c) => {
                      const selected = selectedColor === c;
                      return (
                        <button
                          key={c}
                          type="button"
                          className={clsx(
                            "h-8 w-8 rounded-full border border-transparent transition-transform hover:scale-110",
                            selected && "ring-2 ring-primary ring-offset-2 ring-offset-background"
                          )}
                          style={{ backgroundColor: `var(${c})` }}
                          onClick={() => updateFolderMutation.mutate({ id: folder.id, patch: { color_var: c } })}
                          title={c}
                        />
                      );
                    })}
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-border">
                  <Button
                    type="button"
                    variant="danger"
                    className="w-full"
                    onClick={() => {
                      setFolderEditOpen(null);
                      setFolderDeleteTarget(folder);
                    }}
                  >
                    폴더 삭제
                  </Button>
                </div>
              </div>
            </>
          );
        })()}

      {tagPickerOpen && (
        <TagColorPicker
          anchor={tagPickerOpen.anchor}
          onClose={() => setTagPickerOpen(null)}
          selected={tags.find((t) => t.tag_name === tagPickerOpen.tag)?.color_var ?? null}
          onSelect={async (colorVar: string) => {
            await setTagConfig(tagPickerOpen.tag, colorVar);
            queryClient.invalidateQueries({ queryKey: ['tagConfigs'] });
            queryClient.invalidateQueries({ queryKey: ['tags'] });
            setTagPickerOpen(null);
          }}
        />
      )}

      {tagDeleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-sm transition-opacity"
            onClick={() => setTagDeleteTarget(null)}
            aria-hidden="true"
          />
          <div className="relative bg-background rounded-xl shadow-xl border border-border w-full max-w-md">
            <div className="px-6 py-4 border-b border-border">
              <h3 className="text-lg font-semibold text-text-primary">태그 삭제</h3>
              <p className="text-sm text-text-secondary mt-1">
                {tagDeleteTarget} 태그를 삭제할까요? 연결된 모든 항목에서 이 태그가 제거됩니다.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2 px-6 py-4 bg-surface rounded-b-xl border-t border-border">
              <Button variant="ghost" onClick={() => setTagDeleteTarget(null)}>
                취소
              </Button>
              <Button
                variant="danger"
                onClick={() => deleteTagMutation.mutate(tagDeleteTarget)}
                isLoading={deleteTagMutation.isPending}
              >
                삭제
              </Button>
            </div>
          </div>
        </div>
      )}

      <Modal
        isOpen={!!folderDeleteTarget}
        onClose={() => setFolderDeleteTarget(null)}
        title="폴더 삭제"
        description={
          folderDeleteTarget
            ? `"${folderDeleteTarget.name}" 폴더를 삭제할까요? 폴더에 속한 항목들은 미분류로 이동합니다.`
            : undefined
        }
        footer={
          <>
            <Button variant="ghost" onClick={() => setFolderDeleteTarget(null)}>
              취소
            </Button>
            <Button
              variant="danger"
              onClick={() => folderDeleteTarget && deleteFolderMutation.mutate(folderDeleteTarget.id)}
              isLoading={deleteFolderMutation.isPending}
            >
              삭제
            </Button>
          </>
        }
      />
    </aside>
  );
}

interface SidebarItemProps {
  icon: ReactNode;
  label: string;
  isActive: boolean;
  onClick: () => void;
  count?: number;
  collapsed?: boolean;
}

function SidebarItem({ icon, label, isActive, onClick, count, collapsed = false }: SidebarItemProps) {
  return (
    <button
      onClick={onClick}
      title={label}
      className={clsx(
        "w-full flex items-center rounded-md text-sm font-medium transition-colors",
        collapsed ? "justify-center px-2 py-2" : "gap-3 px-3 py-2",
        isActive ? "bg-primary/10 text-primary" : "text-text-secondary hover:bg-border hover:text-text-primary"
      )}
    >
      <span className={clsx(isActive ? "text-primary" : "text-text-tertiary")}>{icon}</span>
      {!collapsed && (
        <>
          <span className="flex-1 text-left truncate">{label}</span>
          {count !== undefined && <span className="text-xs text-text-tertiary">{count}</span>}
        </>
      )}
    </button>
  );
}

const FOLDER_COLOR_OPTIONS = Array.from({ length: 10 }, (_, i) => `--tag-${i}`);
