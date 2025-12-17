import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { deleteMemo, deleteTodo, fetchFeed, fetchFolders, fetchTags, getApiKey, restoreMemo, restoreTodo, setApiKey, updateMemo, updateTodo, type FeedItem as FeedItemType, type Folder } from '@/lib/api';
import { InputSection } from './InputSection';
import { FeedItem } from './FeedItem';
import { CaretDown, CaretRight, Checks, Gear, MagnifyingGlass, X } from 'phosphor-react';
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import clsx from 'clsx';
import { Modal } from './ui/Modal';
import { Button } from './ui/Button';
import { Input } from './ui/Input';
import { useToast } from './ui/Toast';
import type { ViewId } from '@/lib/view';
import { tagNameFromView } from '@/lib/view';

const keyOf = (it: FeedItemType) => `${it.type}-${it.id}`;
const orderOf = (it: FeedItemType) => (it.sort_order ?? new Date(it.created_at).getTime() / 1000);
const LazyItemDetailEditor = lazy(() => import('./ItemDetailEditor').then((m) => ({ default: m.ItemDetailEditor })));

interface Props {
  currentFolderId: ViewId;
  currentFilter: 'all' | 'todo' | 'memo';
  onSetFilter: (filter: 'all' | 'todo' | 'memo') => void;
}

export function MainContent({ currentFolderId, currentFilter, onSetFilter }: Props) {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  // Fetch Data
  const isTrashView = currentFolderId === 'trash';
  const isArchivedView = currentFolderId === 'archived';
  const isSmartTodoView = currentFolderId === 'today' || currentFolderId === 'week' || currentFolderId === 'past';
  const tagName = tagNameFromView(currentFolderId);
  const effectiveFilter = isSmartTodoView && currentFilter === 'memo' ? 'todo' : currentFilter;
  const [showCompleted, setShowCompleted] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [recentSearches, setRecentSearches] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('goormRecentSearches');
      const parsed = raw ? (JSON.parse(raw) as unknown) : [];
      return Array.isArray(parsed) ? parsed.map((x) => String(x)).filter(Boolean).slice(0, 12) : [];
    } catch {
      return [];
    }
  });
  const [pinnedCollapsed, setPinnedCollapsed] = useState(() => {
    try {
      return localStorage.getItem('goormPinnedCollapsed') === '1';
    } catch {
      return false;
    }
  });
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set());
  const [bulkBusy, setBulkBusy] = useState(false);

  useEffect(() => {
    const id = window.setTimeout(() => setSearchQuery(searchText.trim()), 200);
    return () => window.clearTimeout(id);
  }, [searchText]);

  const addRecentSearch = useCallback((term: string) => {
    const clean = term.trim();
    if (!clean) return;
    setRecentSearches((prev) => {
      const next = [clean, ...prev.filter((x) => x !== clean)].slice(0, 12);
      try {
        localStorage.setItem('goormRecentSearches', JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        !!target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          (target as HTMLElement).isContentEditable);
      if (isEditable) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
      if (e.key === '/') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (!isSmartTodoView) return;
    if (currentFilter !== 'memo') return;
    onSetFilter('todo');
  }, [currentFilter, isSmartTodoView, onSetFilter]);

  useEffect(() => {
    setSelectedKeys(new Set());
  }, [currentFolderId, effectiveFilter, searchQuery]);

  const queryQ = searchQuery ? { q: searchQuery } : {};
  const viewParams =
    currentFolderId === 'trash'
      ? { trashed: true, ...queryQ }
      : currentFolderId === 'archived'
        ? { archived: true, ...queryQ }
        : tagName
          ? { tag: tagName, ...queryQ }
          : typeof currentFolderId === 'number'
            ? { folder_id: currentFolderId, ...queryQ }
            : currentFolderId === 'uncategorized'
              ? { folder_id: 0, ...queryQ }
              : queryQ;

  const feedTypes = isSmartTodoView ? 'todo' : effectiveFilter === 'todo' ? 'todo' : effectiveFilter === 'memo' ? 'memo' : 'todo,memo';
  const feedLimit = isSmartTodoView ? 500 : feedTypes.includes(',') ? 200 : 100;
  const queryParams = { ...viewParams, limit: feedLimit, types: feedTypes };

  const { data: feed } = useQuery({
    queryKey: ['feed', queryParams],
    queryFn: () => fetchFeed(queryParams),
  });

  const { data: folders } = useQuery({ queryKey: ['folders'], queryFn: fetchFolders });
  const { data: tags } = useQuery({ queryKey: ['tags'], queryFn: () => fetchTags() });
  const folderMap = useMemo(() => {
    const map: Record<number, Folder> = {};
    for (const f of folders || []) map[f.id] = f;
    return map;
  }, [folders]);

  // Combine & Sort
  const allItems = feed || [];
  const rawTodos = allItems.filter((it) => it.type === 'todo');
  const visibleMemos = allItems.filter((it) => it.type === 'memo');

  const filteredRecentSearches = useMemo(() => {
    const needle = searchText.trim().toLowerCase();
    if (!needle) return recentSearches.slice(0, 8);
    return recentSearches.filter((t) => t.toLowerCase().includes(needle)).slice(0, 8);
  }, [recentSearches, searchText]);

  const removeRecentSearch = useCallback((term: string) => {
    setRecentSearches((prev) => {
      const next = prev.filter((t) => t !== term);
      try {
        localStorage.setItem('goormRecentSearches', JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const startOfToday = (() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  })();

  const addDays = (base: Date, days: number) => {
    const d = new Date(base);
    d.setDate(d.getDate() + days);
    return d;
  };

  const visibleTodos = isSmartTodoView
    ? rawTodos.filter((t) => {
        if (!t.due_at) return false;
        const due = new Date(t.due_at);
        if (Number.isNaN(due.getTime())) return false;
        const dueTime = due.getTime();
        const start = startOfToday.getTime();

        if (currentFolderId === 'today') {
          const end = addDays(startOfToday, 1).getTime();
          return dueTime >= start && dueTime < end;
        }
        if (currentFolderId === 'week') {
          const end = addDays(startOfToday, 7).getTime();
          return dueTime >= start && dueTime < end;
        }
        // past
        return dueTime < start;
      })
    : rawTodos;
  const filteredTodos = showCompleted ? visibleTodos : visibleTodos.filter((t) => !t.completed);

  const availableTags = (tags || []).map((t) => t.tag_name).sort((a, b) => a.localeCompare(b));

  const [draggingKey, setDraggingKey] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState<{ key: string; position: 'before' | 'after' } | null>(null);
  const mainScrollRef = useRef<HTMLElement | null>(null);

  const itemsRef = useRef<FeedItemType[]>([]);
  const itemByKeyRef = useRef<Map<string, FeedItemType>>(new Map());

  const draggingKeyRef = useRef<string | null>(null);
  const baseOrderRef = useRef<string[] | null>(null);
  const dragOverRef = useRef<{ key: string; position: 'before' | 'after' } | null>(null);
  const dragMetaRef = useRef<{ offsetX: number; offsetY: number } | null>(null);
  const dragOverlayElRef = useRef<HTMLElement | null>(null);
  const pendingPointerRef = useRef<{ x: number; y: number } | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const windowPointerMoveRef = useRef<(e: PointerEvent) => void>(() => {});
  const windowPointerUpRef = useRef<(e: PointerEvent) => void>(() => {});

  const handleWindowPointerMove = useCallback((e: PointerEvent) => windowPointerMoveRef.current(e), []);
  const handleWindowPointerUp = useCallback((e: PointerEvent) => windowPointerUpRef.current(e), []);

  const items: FeedItemType[] = [...filteredTodos, ...visibleMemos].sort((a, b) => {
    const aPinned = a.pinned;
    const bPinned = b.pinned;
    if (aPinned !== bPinned) return aPinned ? -1 : 1;
    const aOrder = a.sort_order ?? new Date(a.created_at).getTime() / 1000;
    const bOrder = b.sort_order ?? new Date(b.created_at).getTime() / 1000;
    if (aOrder !== bOrder) return bOrder - aOrder;
    if (isSmartTodoView && a.type === 'todo' && b.type === 'todo') {
      const aDue = a.due_at ? new Date(a.due_at).getTime() : Number.POSITIVE_INFINITY;
      const bDue = b.due_at ? new Date(b.due_at).getTime() : Number.POSITIVE_INFINITY;
      if (aDue !== bDue) return aDue - bDue;
    }
    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
  });
  itemsRef.current = items;
  const pinnedItems = useMemo(() => items.filter((it) => !!it.pinned), [items]);
  const unpinnedItems = useMemo(() => items.filter((it) => !it.pinned), [items]);
  const selectedItems = useMemo(() => items.filter((it) => selectedKeys.has(keyOf(it))), [items, selectedKeys]);
  const hasPinnedSelection = useMemo(() => selectedItems.some((it) => it.pinned), [selectedItems]);
  const bulkLock = hasPinnedSelection && !isTrashView;

  useEffect(() => {
    setSelectedKeys((prev) => {
      if (prev.size === 0) return prev;
      const validKeys = new Set(items.map(keyOf));
      let changed = false;
      const next = new Set<string>();
      for (const k of prev) {
        if (validKeys.has(k)) next.add(k);
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, [items]);

  const toggleSelected = useCallback((k: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });
    setSelectionMode(true);
  }, []);

  const clearSelection = useCallback(() => {
    setSelectedKeys(new Set());
  }, []);

  const selectAllVisible = useCallback(() => {
    setSelectedKeys(new Set(items.map(keyOf)));
    setSelectionMode(true);
  }, [items]);

  const runBulk = useCallback(
    async (label: string, fn: () => Promise<void>) => {
      if (bulkBusy) return;
      setBulkBusy(true);
      try {
        await fn();
        pushToast({ kind: 'success', message: `${label} 완료` });
      } catch {
        pushToast({ kind: 'error', message: `${label}에 실패했어요. 다시 시도해주세요.` });
      } finally {
        setBulkBusy(false);
        clearSelection();
        queryClient.invalidateQueries({ queryKey: ['feed'] });
        queryClient.invalidateQueries({ queryKey: ['tags'] });
        queryClient.invalidateQueries({ queryKey: ['stats'] });
      }
    },
    [bulkBusy, clearSelection, pushToast, queryClient]
  );
  useEffect(() => {
    try {
      localStorage.setItem('goormPinnedCollapsed', pinnedCollapsed ? '1' : '0');
    } catch {
      // ignore
    }
  }, [pinnedCollapsed]);

  const updateSortOrderMutation = useMutation({
    mutationFn: async ({ item, sort_order }: { item: FeedItemType; sort_order: number }) => {
      if (item.type === 'todo') return updateTodo(item.id, { sort_order });
      return updateMemo(item.id, { sort_order });
    },
    onError: () => {
      queryClient.invalidateQueries({ queryKey: ['feed'] });
    },
  });

  const itemByKey = useMemo(() => new Map(items.map((it) => [keyOf(it), it] as const)), [items]);
  itemByKeyRef.current = itemByKey;

  const [detailKey, setDetailKey] = useState<string | null>(null);
  const detailItem = detailKey ? itemByKey.get(detailKey) ?? null : null;
  const [wideDetail, setWideDetail] = useState(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia('(min-width: 1200px)').matches;
  });

  useEffect(() => {
    if (!detailKey) return;
    if (detailItem) return;
    setDetailKey(null);
  }, [detailItem, detailKey]);

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1200px)');
    const apply = () => setWideDetail(mq.matches);
    apply();
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', apply);
      return () => mq.removeEventListener('change', apply);
    }
    mq.addListener(apply);
    return () => mq.removeListener(apply);
  }, []);

  const applyOptimisticSortOrder = (it: FeedItemType, sort_order: number) => {
    queryClient.setQueriesData<FeedItemType[]>({ queryKey: ['feed'] }, (old) =>
      old?.map((x) => (x.type === it.type && x.id === it.id ? ({ ...x, sort_order } as FeedItemType) : x))
    );
  };

  const stopPointerDragArtifacts = useCallback(() => {
    window.removeEventListener('pointermove', handleWindowPointerMove);
    window.removeEventListener('pointerup', handleWindowPointerUp);
    window.removeEventListener('pointercancel', handleWindowPointerUp);

    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    pendingPointerRef.current = null;

    try {
      dragOverlayElRef.current?.remove();
    } catch {
      // ignore
    }
    dragOverlayElRef.current = null;
    dragMetaRef.current = null;

    draggingKeyRef.current = null;
    baseOrderRef.current = null;
    dragOverRef.current = null;

    document.body.style.userSelect = '';
    document.body.style.cursor = '';
  }, [handleWindowPointerMove, handleWindowPointerUp]);

  const finishDrag = () => {
    stopPointerDragArtifacts();
    setDraggingKey(null);
    setDragOver(null);
  };

  useEffect(() => () => stopPointerDragArtifacts(), [stopPointerDragArtifacts]);

  const commitReorder = (dragKey: string, targetKey: string, position: 'before' | 'after') => {
    const dragged = itemByKeyRef.current.get(dragKey) ?? itemsRef.current.find((it) => keyOf(it) === dragKey) ?? null;
    const target = itemByKeyRef.current.get(targetKey) ?? itemsRef.current.find((it) => keyOf(it) === targetKey) ?? null;
    if (!dragged || !target) return;
    if (dragKey === targetKey) return;
    if (dragged.pinned !== target.pinned) return;

    const baseOrder = baseOrderRef.current ?? itemsRef.current.map(keyOf);
    const withoutDragged = baseOrder.filter((k) => k !== dragKey);
    const targetIndex = withoutDragged.indexOf(targetKey);
    if (targetIndex === -1) return;
    const insertIndex = position === 'before' ? targetIndex : targetIndex + 1;
    const finalOrder = [...withoutDragged];
    finalOrder.splice(insertIndex, 0, dragKey);

    const groupKeys = finalOrder.filter((k) => {
      const it = itemByKeyRef.current.get(k);
      return it && it.pinned === dragged.pinned;
    });
    const draggedIndex = groupKeys.indexOf(dragKey);
    if (draggedIndex === -1) return;
    const prevKey = draggedIndex > 0 ? groupKeys[draggedIndex - 1] : null;
    const nextKey = draggedIndex < groupKeys.length - 1 ? groupKeys[draggedIndex + 1] : null;
    const prev = prevKey ? itemByKeyRef.current.get(prevKey) ?? null : null;
    const next = nextKey ? itemByKeyRef.current.get(nextKey) ?? null : null;

    const prevOrder = prev ? orderOf(prev) : null;
    const nextOrder = next ? orderOf(next) : null;

    let newOrder: number;
    if (prevOrder !== null && nextOrder !== null) newOrder = (prevOrder + nextOrder) / 2;
    else if (nextOrder !== null) newOrder = nextOrder + 1;
    else if (prevOrder !== null) newOrder = prevOrder - 1;
    else newOrder = Date.now() / 1000;

    if (!Number.isFinite(newOrder)) newOrder = Date.now() / 1000;

    applyOptimisticSortOrder(dragged, newOrder);
    updateSortOrderMutation.mutate({ item: dragged, sort_order: newOrder });
  };

  windowPointerMoveRef.current = (e: PointerEvent) => {
    const dragKey = draggingKeyRef.current;
    if (!dragKey) return;
    e.preventDefault();

    pendingPointerRef.current = { x: e.clientX, y: e.clientY };
    if (rafIdRef.current !== null) return;
    rafIdRef.current = requestAnimationFrame(() => {
      rafIdRef.current = null;
      const pending = pendingPointerRef.current;
      if (!pending) return;
      const { x, y } = pending;

      const meta = dragMetaRef.current;
      const overlay = dragOverlayElRef.current;
      if (meta && overlay) {
        overlay.style.transform = `translate3d(${x - meta.offsetX}px, ${y - meta.offsetY}px, 0) scale(1.02)`;
      }

      const scroller = mainScrollRef.current;
      const scrollerRect = scroller?.getBoundingClientRect() ?? null;
      const inScroller =
        !!scrollerRect &&
        x >= scrollerRect.left &&
        x <= scrollerRect.right &&
        y >= scrollerRect.top &&
        y <= scrollerRect.bottom;
      if (scroller) {
        const edge = 48;
        if (scrollerRect && y < scrollerRect.top + edge) scroller.scrollBy({ top: -14 });
        else if (scrollerRect && y > scrollerRect.bottom - edge) scroller.scrollBy({ top: 14 });
      }

      const el = document.elementFromPoint(x, y) as HTMLElement | null;
      const card = el?.closest('[data-item-key]') as HTMLElement | null;
      const targetKey = card?.dataset.itemKey;

      if (!targetKey || targetKey === dragKey) {
        // Keep the last valid target while the pointer is still inside the list
        // so drops between cards still reorder naturally.
        if (!inScroller && dragOverRef.current) {
          dragOverRef.current = null;
          setDragOver(null);
        }
        return;
      }

      const dragged = itemByKeyRef.current.get(dragKey);
      const target = itemByKeyRef.current.get(targetKey);
      if (!dragged || !target || dragged.pinned !== target.pinned) {
        if (dragOverRef.current) {
          dragOverRef.current = null;
          setDragOver(null);
        }
        return;
      }

      const rect = card.getBoundingClientRect();
      const position: 'before' | 'after' = y < rect.top + rect.height / 2 ? 'before' : 'after';
      const nextOver = { key: targetKey, position };

      const prevOver = dragOverRef.current;
      const overChanged = !prevOver || prevOver.key !== nextOver.key || prevOver.position !== nextOver.position;
      if (!overChanged) return;

      dragOverRef.current = nextOver;
      setDragOver(nextOver);
    });
  };

  windowPointerUpRef.current = (e: PointerEvent) => {
    const dragKey = draggingKeyRef.current;
    if (!dragKey) return;
    e.preventDefault();

    const x = e.clientX;
    const y = e.clientY;
    const scroller = mainScrollRef.current;
    const scrollerRect = scroller?.getBoundingClientRect() ?? null;
    const inScroller =
      !!scrollerRect &&
      x >= scrollerRect.left &&
      x <= scrollerRect.right &&
      y >= scrollerRect.top &&
      y <= scrollerRect.bottom;
    if (!inScroller) {
      finishDrag();
      return;
    }

    const el = document.elementFromPoint(x, y) as HTMLElement | null;
    const card = el?.closest('[data-item-key]') as HTMLElement | null;
    const targetKey = card?.dataset.itemKey;

    if (targetKey && targetKey !== dragKey) {
      const dragged = itemByKeyRef.current.get(dragKey);
      const target = itemByKeyRef.current.get(targetKey);
      if (dragged && target && dragged.pinned === target.pinned) {
        const rect = card.getBoundingClientRect();
        const position: 'before' | 'after' = y < rect.top + rect.height / 2 ? 'before' : 'after';
        commitReorder(dragKey, targetKey, position);
        finishDrag();
        return;
      }
    }

    const over = dragOverRef.current;
    if (over) {
      commitReorder(dragKey, over.key, over.position);
      finishDrag();
      return;
    }

    const dragged = itemByKeyRef.current.get(dragKey) ?? null;
    if (!dragged || !scroller) {
      finishDrag();
      return;
    }

    const cards = Array.from(scroller.querySelectorAll<HTMLElement>('[data-item-key]')).filter((el) => {
      const key = el.dataset.itemKey;
      if (!key || key === dragKey) return false;
      const it = itemByKeyRef.current.get(key);
      return !!it && it.pinned === dragged.pinned;
    });

    if (cards.length === 0) {
      finishDrag();
      return;
    }

    let targetKey2: string | null = null;
    let position2: 'before' | 'after' = 'after';
    for (const el2 of cards) {
      const key = el2.dataset.itemKey;
      if (!key) continue;
      const rect = el2.getBoundingClientRect();
      if (y < rect.top + rect.height / 2) {
        targetKey2 = key;
        position2 = 'before';
        break;
      }
    }
    if (!targetKey2) {
      targetKey2 = cards[cards.length - 1].dataset.itemKey ?? null;
      position2 = 'after';
    }
    if (targetKey2) commitReorder(dragKey, targetKey2, position2);
    finishDrag();
  };

  const startReorder = useCallback((e: ReactPointerEvent<HTMLButtonElement>, item: FeedItemType, cardEl: HTMLElement) => {
    if (draggingKeyRef.current) return;
    if (item.pinned) return;
    const dragKey = keyOf(item);
    setDraggingKey(dragKey);
    draggingKeyRef.current = dragKey;

    setDragOver(null);
    dragOverRef.current = null;

    const initialOrder = itemsRef.current.map(keyOf);
    baseOrderRef.current = initialOrder;

    try {
      dragOverlayElRef.current?.remove();
    } catch {
      // ignore
    }

    const rect = cardEl.getBoundingClientRect();
    const offsetX = e.clientX - rect.left;
    const offsetY = e.clientY - rect.top;
    dragMetaRef.current = { offsetX, offsetY };

    const clone = cardEl.cloneNode(true) as HTMLElement;
    clone.querySelectorAll('img').forEach((img) => {
      const el = img as HTMLImageElement;
      try {
        el.loading = 'eager';
        el.decoding = 'async';
      } catch {
        // ignore
      }
    });
    clone.style.width = `${rect.width}px`;
    clone.style.position = 'fixed';
    clone.style.left = '0';
    clone.style.top = '0';
    clone.style.pointerEvents = 'none';
    clone.style.margin = '0';
    clone.style.zIndex = '1000';
    clone.style.willChange = 'transform';
    clone.style.transformOrigin = 'top left';
    clone.style.transform = `translate3d(${e.clientX - offsetX}px, ${e.clientY - offsetY}px, 0) scale(1.02)`;
    clone.style.boxShadow = '0 20px 50px rgba(0,0,0,0.35)';
    clone.style.opacity = '1';
    document.body.appendChild(clone);
    dragOverlayElRef.current = clone;

    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'grabbing';

    window.addEventListener('pointermove', handleWindowPointerMove, { passive: false });
    window.addEventListener('pointerup', handleWindowPointerUp, { passive: false });
    window.addEventListener('pointercancel', handleWindowPointerUp, { passive: false });
  }, [handleWindowPointerMove, handleWindowPointerUp]);

  const handleOpenDetail = useCallback((it: FeedItemType) => setDetailKey(keyOf(it)), []);

  const getTitle = () => {
    if (currentFolderId === 'all') return '모든 항목';
    if (currentFolderId === 'today') return '오늘 할 일';
    if (currentFolderId === 'week') return '일주일';
    if (currentFolderId === 'past') return '지난 할 일';
    if (currentFolderId === 'uncategorized') return '분류되지 않음';
    if (currentFolderId === 'archived') return '보관함';
    if (currentFolderId === 'trash') return '휴지통';
    if (tagName) return tagName;
    return folders?.find(f => f.id === currentFolderId)?.name || '폴더';
  };

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(() => document.documentElement.classList.contains('dark'));
  const [apiKeyDraft, setApiKeyDraft] = useState(() => getApiKey());

  const toggleDarkMode = () => {
    const next = !darkMode;
    setDarkMode(next);
    try {
      localStorage.setItem('homeTodoMemoTheme', next ? 'dark' : 'light');
    } catch {
      // ignore
    }
    document.documentElement.classList.toggle('dark', next);
  };

  useEffect(() => {
    if (!settingsOpen) return;
    setApiKeyDraft(getApiKey());
  }, [settingsOpen]);

  return (
    <div className="flex-1 h-full flex overflow-hidden bg-surface">
      <div className="flex-1 h-full flex flex-col overflow-hidden">
        {/* Top Bar */}
        <header
          className="min-h-16 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-4 px-4 sm:px-6 py-3 sm:py-0 bg-background border-b border-border flex-shrink-0 z-10"
          onContextMenu={(e) => e.preventDefault()}
          onDragStart={(e) => e.preventDefault()}
        >
          <div className="flex items-center justify-between gap-3 min-w-0">
            <h2 className="text-lg sm:text-xl font-bold text-text truncate">{getTitle()}</h2>
            <button
              className="sm:hidden p-2 text-text-muted hover:text-text hover:bg-surface rounded-full transition-colors cursor-pointer"
              onClick={() => setSettingsOpen(true)}
              title="설정"
            >
              <Gear size={20} />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-4 min-w-0">
            <div className="flex p-1 bg-surface rounded-lg border border-border">
              {(['all', 'todo', 'memo'] as const).map((f) => (
                <button
                  key={f}
                  onClick={() => onSetFilter(f)}
                  disabled={isSmartTodoView && f === 'memo'}
                  className={clsx(
                    "px-3 py-1 text-xs font-semibold rounded-md transition-all",
                    currentFilter === f ? "bg-background text-primary shadow-sm" : "text-text-muted hover:text-text",
                    isSmartTodoView && f === 'memo'
                      ? "opacity-40 cursor-not-allowed hover:text-text-muted"
                      : "cursor-pointer"
                  )}
                >
                  {f === 'all' ? '전체' : f === 'todo' ? '투두' : '메모'}
                </button>
              ))}
            </div>

            {!isTrashView && effectiveFilter !== 'memo' && (
              <button
                type="button"
                onClick={() => setShowCompleted((prev) => !prev)}
                className={clsx(
                  "px-3 py-1 text-xs font-semibold rounded-md border transition-colors",
                  showCompleted
                    ? "bg-background border-border text-text hover:bg-surface"
                    : "bg-surface border-border text-text-muted hover:text-text hover:bg-border"
                )}
                title={showCompleted ? "완료된 항목 숨기기" : "완료된 항목 보기"}
              >
                {showCompleted ? "완료 숨김" : "완료 보기"}
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setSelectionMode((prev) => {
                  const next = !prev;
                  if (prev) clearSelection();
                  return next;
                });
              }}
              className={clsx(
                "px-3 py-1 text-xs font-semibold rounded-md border transition-colors inline-flex items-center gap-1.5",
                selectionMode
                  ? "bg-background border-border text-text hover:bg-surface"
                  : "bg-surface border-border text-text-muted hover:text-text hover:bg-border"
              )}
              title={selectionMode ? "선택 모드 종료" : "일괄 선택 모드"}
            >
              <Checks size={14} />
              <span>선택{selectedKeys.size > 0 ? ` (${selectedKeys.size})` : ''}</span>
            </button>

            <div className="relative flex items-center min-w-0 flex-1 sm:flex-none">
                <MagnifyingGlass size={16} className="absolute left-3 text-text-tertiary" />
                <Input
                  ref={searchInputRef}
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  onFocus={() => setSearchOpen(true)}
                  onBlur={() => {
                    window.setTimeout(() => setSearchOpen(false), 120);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      const q = searchText.trim();
                      setSearchQuery(q);
                      addRecentSearch(q);
                      setSearchOpen(false);
                      return;
                    }
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      if (searchText.trim()) {
                        setSearchText('');
                        setSearchQuery('');
                      } else {
                        setSearchOpen(false);
                        (e.currentTarget as HTMLInputElement).blur();
                      }
                    }
                  }}
                  placeholder="검색…"
                  className="h-8 w-full sm:w-[260px] sm:max-w-[40vw] pl-9 pr-9 text-sm"
                />
                {searchText.trim().length > 0 && (
                  <button
                    type="button"
                    className="absolute right-2 inline-flex h-6 w-6 items-center justify-center rounded-full text-text-tertiary hover:text-text hover:bg-surface"
                    onClick={() => {
                      setSearchText('');
                      setSearchQuery('');
                      searchInputRef.current?.focus();
                    }}
                    title="검색 지우기"
                  >
                    <X size={14} />
                  </button>
                )}

                {searchOpen && filteredRecentSearches.length > 0 && (
                  <div className="absolute left-0 top-full mt-1 w-full overflow-hidden rounded-lg border border-border bg-background shadow-lg z-20">
                    <div className="px-3 py-2 text-[11px] font-semibold text-text-tertiary">최근 검색</div>
                    <div className="max-h-56 overflow-y-auto">
                      {filteredRecentSearches.map((term) => (
                        <div key={term} className="flex items-center">
                          <button
                            type="button"
                            className="flex-1 flex items-center gap-2 px-3 py-2 text-sm text-text hover:bg-surface"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => {
                              setSearchText(term);
                              setSearchQuery(term);
                              addRecentSearch(term);
                              setSearchOpen(false);
                              searchInputRef.current?.focus();
                            }}
                          >
                            <MagnifyingGlass size={14} className="text-text-tertiary" />
                            <span className="truncate">{term}</span>
                          </button>
                          <button
                            type="button"
                            className="mr-2 inline-flex h-7 w-7 items-center justify-center rounded-full text-text-tertiary hover:text-text hover:bg-surface"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => removeRecentSearch(term)}
                            title="최근 검색 삭제"
                          >
                            <X size={14} />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
          </div>

          <button
            className="hidden sm:inline-flex p-2 text-text-muted hover:text-text hover:bg-surface rounded-full transition-colors cursor-pointer"
            onClick={() => setSettingsOpen(true)}
            title="설정"
          >
            <Gear size={20} />
          </button>
        </header>

        {/* Content Area */}
        <main ref={mainScrollRef} className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="max-w-[1200px] mx-auto">
             {!isTrashView && !isArchivedView && (
               <div className="sticky top-0 z-20 bg-surface/90 backdrop-blur pb-3">
                 <InputSection
                   key={currentFolderId}
                   currentFolderId={currentFolderId}
                   availableTags={availableTags}
                   preferredTab={effectiveFilter === 'all' ? undefined : effectiveFilter}
                 />
               </div>
             )}

             {selectionMode && (
               <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 py-2">
                 <div className="flex items-center gap-2">
                   <span className="text-sm font-semibold text-text tabular-nums">{selectedKeys.size}개 선택됨</span>
                   {bulkLock && (
                     <span className="text-xs text-text-tertiary">고정된 항목은 먼저 고정 해제해주세요</span>
                   )}
                 </div>
                 <div className="flex flex-wrap items-center gap-2">
                   <Button size="sm" variant="ghost" onClick={selectAllVisible} disabled={bulkBusy || items.length === 0}>
                     전체 선택
                   </Button>
                   <Button
                     size="sm"
                     variant="ghost"
                     onClick={clearSelection}
                     disabled={bulkBusy || selectedKeys.size === 0}
                   >
                     선택 해제
                   </Button>
                   <div className="h-5 w-px bg-border mx-1" />

                   {isTrashView ? (
                     <Button
                       size="sm"
                       variant="secondary"
                       disabled={bulkBusy || selectedKeys.size === 0}
                       onClick={() =>
                         runBulk('복구', async () => {
                           for (const it of selectedItems) {
                             if (it.type === 'todo') await restoreTodo(it.id);
                             else await restoreMemo(it.id);
                           }
                         })
                       }
                     >
                       복구
                     </Button>
                   ) : (
                     <>
                       {selectedItems.some((it) => !it.pinned) && (
                         <Button
                           size="sm"
                           variant="secondary"
                           disabled={bulkBusy || selectedKeys.size === 0}
                           onClick={() =>
                             runBulk('고정', async () => {
                               for (const it of selectedItems) {
                                 if (it.type === 'todo') await updateTodo(it.id, { pinned: true });
                                 else await updateMemo(it.id, { pinned: true });
                               }
                             })
                           }
                         >
                           고정
                         </Button>
                       )}

                       {selectedItems.some((it) => it.pinned) && (
                         <Button
                           size="sm"
                           variant="secondary"
                           disabled={bulkBusy || selectedKeys.size === 0}
                           onClick={() =>
                             runBulk('고정 해제', async () => {
                               for (const it of selectedItems) {
                                 if (it.type === 'todo') await updateTodo(it.id, { pinned: false });
                                 else await updateMemo(it.id, { pinned: false });
                               }
                             })
                           }
                         >
                           고정 해제
                         </Button>
                       )}

                       <Button
                         size="sm"
                         variant="secondary"
                         disabled={bulkBusy || selectedKeys.size === 0 || bulkLock}
                         onClick={() =>
                           runBulk(isArchivedView ? '보관 해제' : '보관', async () => {
                             for (const it of selectedItems) {
                               if (it.type === 'todo') await updateTodo(it.id, { archived: !isArchivedView });
                               else await updateMemo(it.id, { archived: !isArchivedView });
                             }
                           })
                         }
                       >
                         {isArchivedView ? '보관 해제' : '보관'}
                       </Button>

                       {selectedItems.filter((it) => it.type === 'todo').some((t) => !t.completed) && (
                         <Button
                           size="sm"
                           variant="secondary"
                           disabled={bulkBusy || selectedKeys.size === 0 || bulkLock}
                           onClick={() =>
                             runBulk('완료', async () => {
                               for (const it of selectedItems) {
                                 if (it.type !== 'todo') continue;
                                 await updateTodo(it.id, { completed: true });
                               }
                             })
                           }
                         >
                           완료
                         </Button>
                       )}

                       {selectedItems.filter((it) => it.type === 'todo').some((t) => t.completed) && (
                         <Button
                           size="sm"
                           variant="secondary"
                           disabled={bulkBusy || selectedKeys.size === 0 || bulkLock}
                           onClick={() =>
                             runBulk('완료 해제', async () => {
                               for (const it of selectedItems) {
                                 if (it.type !== 'todo') continue;
                                 await updateTodo(it.id, { completed: false });
                               }
                             })
                           }
                         >
                           완료 해제
                         </Button>
                       )}

                       <Button
                         size="sm"
                         variant="danger"
                         disabled={bulkBusy || selectedKeys.size === 0 || bulkLock}
                         onClick={() =>
                           runBulk('휴지통으로 이동', async () => {
                             for (const it of selectedItems) {
                               if (it.type === 'todo') await deleteTodo(it.id);
                               else await deleteMemo(it.id);
                             }
                           })
                         }
                       >
                         휴지통
                       </Button>
                     </>
                   )}
                 </div>
               </div>
             )}
             
             <div className="space-y-3">
                {items.length === 0 ? (
                   <div className="text-center py-20 text-text-muted">
                      항목이 없습니다.
                   </div>
                ) : (
                  <>
                    {pinnedItems.length > 0 && (
                      <div className="space-y-2">
                        <button
                          type="button"
                          className="inline-flex items-center gap-2 text-xs font-semibold text-text-tertiary hover:text-text"
                          onClick={() => setPinnedCollapsed((prev) => !prev)}
                          title={pinnedCollapsed ? "고정된 항목 펼치기" : "고정된 항목 접기"}
                        >
                          {pinnedCollapsed ? <CaretRight size={14} /> : <CaretDown size={14} />}
                          <span>고정됨</span>
                          <span className="tabular-nums">({pinnedItems.length})</span>
                        </button>

                        {!pinnedCollapsed && (
                          <div className="space-y-2">
                            {pinnedItems.map((item) => {
                              const itemKey = keyOf(item);
                              return (
                                <FeedItem
                                  key={itemKey}
                                  item={item}
                                  folderMap={folderMap}
                                  isTrashView={isTrashView}
                                  isReordering={!!draggingKey}
                                  isDragging={draggingKey === itemKey}
                                  dragOver={dragOver?.key === itemKey ? dragOver.position : null}
                                  highlightQuery={searchQuery}
                                  selectionMode={selectionMode}
                                  selected={selectedKeys.has(itemKey)}
                                  onToggleSelect={toggleSelected}
                                  onStartReorder={startReorder}
                                  onOpenDetail={handleOpenDetail}
                                />
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}

                    <div className="space-y-2">
                      {unpinnedItems.map((item) => {
                        const itemKey = keyOf(item);
                        return (
                          <FeedItem
                            key={itemKey}
                            item={item}
                            folderMap={folderMap}
                            isTrashView={isTrashView}
                            isReordering={!!draggingKey}
                            isDragging={draggingKey === itemKey}
                            dragOver={dragOver?.key === itemKey ? dragOver.position : null}
                            highlightQuery={searchQuery}
                            selectionMode={selectionMode}
                            selected={selectedKeys.has(itemKey)}
                            onToggleSelect={toggleSelected}
                            onStartReorder={startReorder}
                            onOpenDetail={handleOpenDetail}
                          />
                        );
                      })}
                    </div>
                  </>
                )}
             </div>
          </div>
        </main>

        {/* Settings Modal - Placeholder */}
        <Modal
           isOpen={settingsOpen}
           onClose={() => setSettingsOpen(false)}
           title="설정"
           footer={
              <div className="flex items-center justify-end gap-2">
                <Button
                  variant="secondary"
                  onClick={() => {
                    setApiKeyDraft(getApiKey());
                    setSettingsOpen(false);
                  }}
                >
                  닫기
                </Button>
                <Button
                  onClick={() => {
                    const next = apiKeyDraft.trim();
                    setApiKey(next);
                    queryClient.invalidateQueries({ queryKey: ['feed'] });
                    queryClient.invalidateQueries({ queryKey: ['folders'] });
                    queryClient.invalidateQueries({ queryKey: ['tags'] });
                    queryClient.invalidateQueries({ queryKey: ['tagConfigs'] });
                    queryClient.invalidateQueries({ queryKey: ['stats'] });
                    pushToast({ kind: 'success', message: next ? 'API Key를 저장했어요.' : 'API Key를 제거했어요.' });
                    setSettingsOpen(false);
                  }}
                >
                  저장
                </Button>
              </div>
           }
        >
          <div className="space-y-4">
            <div className="space-y-1">
              <div className="text-sm font-semibold text-text-primary">API Key</div>
              <div className="text-xs text-text-secondary">
                서버에서 `APP_API_KEY`를 설정했다면 여기에 동일한 값을 입력해야 API가 동작합니다.
              </div>
              <Input
                value={apiKeyDraft}
                onChange={(e) => setApiKeyDraft(e.target.value)}
                placeholder="APP_API_KEY"
                className="h-9"
                type="password"
                autoComplete="off"
              />
            </div>

            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-text-primary">다크 모드</div>
                <div className="text-xs text-text-secondary">어두운 테마로 전환합니다.</div>
              </div>
              <button
                type="button"
                onClick={toggleDarkMode}
                className={clsx(
                  'relative inline-flex h-6 w-11 items-center rounded-full transition-colors',
                  darkMode ? 'bg-primary' : 'bg-border'
                )}
                aria-label="다크 모드 토글"
              >
                <span
                  className={clsx(
                    'inline-block h-5 w-5 transform rounded-full bg-background transition-transform shadow',
                    darkMode ? 'translate-x-5' : 'translate-x-1'
                  )}
                />
              </button>
            </div>
          </div>
        </Modal>

        {!wideDetail && detailItem && (
          <Modal
            isOpen={true}
            onClose={() => setDetailKey(null)}
            title={detailItem.type === 'todo' ? '할 일 수정' : '메모 수정'}
            width="xl"
          >
            <Suspense fallback={<div className="text-sm text-text-secondary">불러오는 중...</div>}>
              <LazyItemDetailEditor item={detailItem} folders={folders || []} onClose={() => setDetailKey(null)} />
            </Suspense>
          </Modal>
        )}
      </div>

      {wideDetail && detailItem && (
        <aside className="w-[380px] border-l border-border bg-background h-full overflow-y-auto p-6">
          <div className="flex items-center justify-between mb-4">
            <div className="text-sm font-semibold text-text-primary">
              {detailItem.type === 'todo' ? '할 일 수정' : '메모 수정'}
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 rounded-full"
              onClick={() => setDetailKey(null)}
              title="닫기"
            >
              <X size={18} />
            </Button>
          </div>
          <Suspense fallback={<div className="text-sm text-text-secondary">불러오는 중...</div>}>
            <LazyItemDetailEditor item={detailItem} folders={folders || []} onClose={() => setDetailKey(null)} />
          </Suspense>
        </aside>
      )}
    </div>
  );
}
