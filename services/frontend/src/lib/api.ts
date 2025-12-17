import axios from 'axios';

const API_Base = '/api';
const STORAGE_KEY = 'homeTodoMemoApiKey';

export const api = axios.create({
  baseURL: API_Base,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(STORAGE_KEY);
  if (token) {
    config.headers['X-API-Key'] = token;
  }
  return config;
});

export const setApiKey = (key: string) => {
  if (key) localStorage.setItem(STORAGE_KEY, key);
  else localStorage.removeItem(STORAGE_KEY);
};

export const getApiKey = () => localStorage.getItem(STORAGE_KEY) || '';

export type ListParams = Record<string, string | number | boolean | null | undefined>;

// Types
export interface Folder {
  id: number;
  name: string;
  color_var: string | null;
  icon: string | null;
  created_at: string;
}

export interface TagConfig {
  tag_name: string;
  color_var: string;
}

export interface TagSummary {
  tag_name: string;
  color_var: string | null;
  total_count: number;
  todo_count: number;
  memo_count: number;
}

export interface BaseItem {
  id: number;
  folder_id: number | null;
  tags: string[];
  tags_json?: string; // from DB, but schema returns 'tags' list usually
  deleted_at: string | null;
  sort_order: number | null;
  created_at: string;
  updated_at: string;
}

export interface Todo extends BaseItem {
  type: 'todo';
  title: string;
  description: string | null;
  completed: boolean;
  due_at: string | null;
  ticktick_id?: string | null;
  source?: string;
  pinned: boolean;
  archived_at: string | null;
}

export interface Memo extends BaseItem {
  type: 'memo';
  title: string | null;
  content: string;
  pinned: boolean;
  archived_at: string | null;
}

export type FeedItem = Todo | Memo;

export interface UploadedFile {
  url: string;
  filename: string;
  content_type: string;
  size: number;
}

export type Stats = {
  all: number;
  today: number;
  week: number;
  past: number;
  uncategorized: number;
  archived: number;
  trash: number;
  todos: {
    active: number;
    archived: number;
    trashed: number;
    today: number;
    week: number;
    past: number;
  };
  memos: {
    active: number;
    archived: number;
    trashed: number;
  };
};

// API Calls
export const fetchFolders = async () => {
  const { data } = await api.get<Folder[]>('/folders');
  return data;
};

export const createFolder = async (name: string) => {
  const { data } = await api.post<Folder>('/folders', { name });
  return data;
};

export type FolderPatch = Partial<Pick<Folder, 'name' | 'color_var' | 'icon'>>;

export const updateFolder = async (id: number, patch: FolderPatch) => {
  const { data } = await api.patch<Folder>(`/folders/${id}`, patch);
  return data;
};

export const deleteFolder = async (id: number) => {
  await api.delete(`/folders/${id}`);
};

export const fetchStats = async () => {
  const { data } = await api.get<Stats>('/stats');
  return data;
};

export const fetchTagConfigs = async () => {
  const { data } = await api.get<TagConfig[]>('/tags/configs');
  return data;
};

export const setTagConfig = async (tag_name: string, color_var: string) => {
  const { data } = await api.post<TagConfig>('/tags/config', { tag_name, color_var });
  return data;
};

export const fetchTags = async (params: ListParams = {}) => {
  const { data } = await api.get<TagSummary[]>('/tags', { params });
  return data;
};

export const deleteTag = async (tag_name: string) => {
  const clean = tag_name.trim().replace(/^#/, '');
  const { data } = await api.delete(`/tags/${encodeURIComponent(clean)}`);
  return data;
};

export const fetchTodos = async (params: ListParams = {}) => {
  const { data } = await api.get<Todo[]>('/todos', { params });
  return data.map(i => ({ ...i, type: 'todo' as const }));
};

export const fetchMemos = async (params: ListParams = {}) => {
  const { data } = await api.get<Memo[]>('/memos', { params });
  return data.map(i => ({ ...i, type: 'memo' as const }));
};

export const fetchFeed = async (params: ListParams = {}) => {
  const { data } = await api.get<FeedItem[]>('/feed', { params });
  return data;
};

export const createTodo = async (payload: Partial<Todo>) => {
  const { data } = await api.post<Todo>('/todos', payload);
  return { ...data, type: 'todo' as const };
};

export type TodoPatch = Partial<Pick<Todo, 'title' | 'description' | 'completed' | 'due_at' | 'ticktick_id' | 'source' | 'folder_id' | 'tags'>> & {
  pinned?: boolean;
  sort_order?: number | null;
  archived?: boolean;
};

export const updateTodo = async (id: number, payload: TodoPatch) => {
  const { data } = await api.patch<Todo>(`/todos/${id}`, payload);
  return { ...data, type: 'todo' as const };
};

export const deleteTodo = async (id: number) => {
  await api.delete(`/todos/${id}`);
};

export const restoreTodo = async (id: number) => {
  const { data } = await api.post(`/todos/${id}/restore`);
  return data;
};

export interface ConfirmationRequired {
  confirmation_required: true;
  entity_type: string;
  entity_id: number;
  confirm_token: string;
  expires_at: string;
}

export interface DeleteResult {
  deleted: boolean;
}

export const requestPermanentDeleteTodo = async (id: number) => {
  const { data } = await api.post<ConfirmationRequired>(`/todos/${id}/permanent-token`);
  return data;
};

export const confirmPermanentDeleteTodo = async (id: number, confirm_token: string) => {
  const { data } = await api.delete<DeleteResult>(`/todos/${id}/permanent`, { params: { confirm_token } });
  return data;
};

export const createMemo = async (payload: Partial<Memo>) => {
  const { data } = await api.post<Memo>('/memos', payload);
  return { ...data, type: 'memo' as const };
};

export type MemoPatch = Partial<Pick<Memo, 'title' | 'content' | 'tags' | 'folder_id'>> & {
  pinned?: boolean;
  sort_order?: number | null;
  archived?: boolean;
};

export const updateMemo = async (id: number, payload: MemoPatch) => {
  const { data } = await api.patch<Memo>(`/memos/${id}`, payload);
  return { ...data, type: 'memo' as const };
};

export const deleteMemo = async (id: number) => {
  await api.delete(`/memos/${id}`);
};

export const restoreMemo = async (id: number) => {
  const { data } = await api.post(`/memos/${id}/restore`);
  return data;
};

export const requestPermanentDeleteMemo = async (id: number) => {
  const { data } = await api.post<ConfirmationRequired>(`/memos/${id}/permanent-token`);
  return data;
};

export const confirmPermanentDeleteMemo = async (id: number, confirm_token: string) => {
  const { data } = await api.delete<DeleteResult>(`/memos/${id}/permanent`, { params: { confirm_token } });
  return data;
};

export const uploadFile = async (file: File) => {
  const form = new FormData();
  form.append('file', file);
  const { data } = await api.post<UploadedFile>('/uploads', form);
  return data;
};
