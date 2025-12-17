export type ViewId =
  | number
  | 'all'
  | 'today'
  | 'week'
  | 'past'
  | 'uncategorized'
  | 'archived'
  | 'trash'
  | `tag:${string}`;

export const isTagView = (view: ViewId): view is `tag:${string}` =>
  typeof view === 'string' && view.startsWith('tag:');

export const tagNameFromView = (view: ViewId): string | null => {
  if (!isTagView(view)) return null;
  const name = view.slice('tag:'.length).trim();
  return name || null;
};
