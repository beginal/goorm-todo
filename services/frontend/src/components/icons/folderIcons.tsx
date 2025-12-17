import type { ReactNode } from 'react';

export type FolderIconKey =
  | 'folder'
  | 'pin'
  | 'calendar'
  | 'brain'
  | 'work'
  | 'home'
  | 'check'
  | 'note'
  | 'box'
  | 'receipt'
  | 'library'
  | 'light'
  | 'settings'
  | 'rocket'
  | 'restaurant'
  | 'run';

export const FOLDER_ICON_OPTIONS: FolderIconKey[] = [
  'folder',
  'pin',
  'calendar',
  'brain',
  'work',
  'home',
  'check',
  'note',
  'box',
  'receipt',
  'library',
  'light',
  'settings',
  'rocket',
  'restaurant',
  'run',
];

const EMOJI_TO_KEY: Record<string, FolderIconKey> = {
  '📁': 'folder',
  '📌': 'pin',
  '🗓️': 'calendar',
  '🧠': 'brain',
  '💼': 'work',
  '🏠': 'home',
  '✅': 'check',
  '📝': 'note',
  '📦': 'box',
  '🧾': 'receipt',
  '📚': 'library',
  '💡': 'light',
  '⚙️': 'settings',
  '🚀': 'rocket',
  '🍽️': 'restaurant',
  '🏃‍♂️': 'run',
};

const isFolderIconKey = (value: string): value is FolderIconKey =>
  (FOLDER_ICON_OPTIONS as readonly string[]).includes(value);

export function normalizeFolderIcon(icon: string | null | undefined): FolderIconKey {
  const raw = (icon || '').trim();
  if (!raw) return 'folder';
  if (isFolderIconKey(raw)) return raw;
  if (EMOJI_TO_KEY[raw]) return EMOJI_TO_KEY[raw];
  return 'folder';
}

export function FolderIcon({
  icon,
  size = 18,
  title,
}: {
  icon: FolderIconKey;
  size?: number;
  title?: string;
}): ReactNode {
  const common = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    xmlns: 'http://www.w3.org/2000/svg',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };

  switch (icon) {
    case 'folder':
      return (
        <svg {...common} aria-hidden="true">
          {title ? <title>{title}</title> : null}
          <path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" />
        </svg>
      );
    case 'pin':
      return (
        <svg {...common} aria-hidden="true">
          {title ? <title>{title}</title> : null}
          <path d="M9 3l6 6" />
          <path d="M7 5l4 4-2 7 3-3 7-2-4-4" />
          <path d="M12 14v7" />
        </svg>
      );
    case 'calendar':
      return (
        <svg {...common} aria-hidden="true">
          {title ? <title>{title}</title> : null}
          <path d="M7 3v2M17 3v2" />
          <path d="M4 7h16" />
          <path d="M5 5h14a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z" />
        </svg>
      );
    case 'brain':
      return (
        <svg {...common} aria-hidden="true">
          {title ? <title>{title}</title> : null}
          <path d="M9 4a3 3 0 0 0-3 3v2a3 3 0 0 0 0 6v1a3 3 0 0 0 3 3" />
          <path d="M15 4a3 3 0 0 1 3 3v2a3 3 0 0 1 0 6v1a3 3 0 0 1-3 3" />
          <path d="M12 4v16" />
        </svg>
      );
    case 'work':
      return (
        <svg {...common} aria-hidden="true">
          {title ? <title>{title}</title> : null}
          <path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2" />
          <path d="M4 7h16v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7z" />
          <path d="M4 12h16" />
        </svg>
      );
    case 'home':
      return (
        <svg {...common} aria-hidden="true">
          {title ? <title>{title}</title> : null}
          <path d="M3 10.5 12 3l9 7.5" />
          <path d="M5 10v11h14V10" />
        </svg>
      );
    case 'check':
      return (
        <svg {...common} aria-hidden="true">
          {title ? <title>{title}</title> : null}
          <path d="M20 6 9 17l-5-5" />
          <path d="M12 22a10 10 0 1 0-10-10" opacity="0.25" />
        </svg>
      );
    case 'note':
      return (
        <svg {...common} aria-hidden="true">
          {title ? <title>{title}</title> : null}
          <path d="M7 3h10a2 2 0 0 1 2 2v14l-4-4H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" />
          <path d="M8 7h8M8 11h6" />
        </svg>
      );
    case 'box':
      return (
        <svg {...common} aria-hidden="true">
          {title ? <title>{title}</title> : null}
          <path d="M21 8.5 12 3 3 8.5 12 14l9-5.5z" />
          <path d="M3 8.5V16l9 5 9-5V8.5" />
          <path d="M12 14v7" />
        </svg>
      );
    case 'receipt':
      return (
        <svg {...common} aria-hidden="true">
          {title ? <title>{title}</title> : null}
          <path d="M6 3h12v18l-2-1-2 1-2-1-2 1-2-1-2 1V3z" />
          <path d="M8 7h8M8 11h8M8 15h6" />
        </svg>
      );
    case 'library':
      return (
        <svg {...common} aria-hidden="true">
          {title ? <title>{title}</title> : null}
          <path d="M6 4h12v16H6z" />
          <path d="M9 8h6M9 12h6M9 16h4" />
        </svg>
      );
    case 'light':
      return (
        <svg {...common} aria-hidden="true">
          {title ? <title>{title}</title> : null}
          <path d="M9 18h6" />
          <path d="M10 22h4" />
          <path d="M12 2a7 7 0 0 0-4 12c.6.5 1 1.2 1 2v1h6v-1c0-.8.4-1.5 1-2a7 7 0 0 0-4-12z" />
        </svg>
      );
    case 'settings':
      return (
        <svg {...common} aria-hidden="true">
          {title ? <title>{title}</title> : null}
          <path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" />
          <path d="M19.4 15a7.9 7.9 0 0 0 .1-2l2-1.5-2-3.5-2.4.5a8 8 0 0 0-1.7-1l-.4-2.5h-4l-.4 2.5a8 8 0 0 0-1.7 1L4.5 8l-2 3.5L4.5 13a7.9 7.9 0 0 0 .1 2l-2 1.5 2 3.5 2.4-.5a8 8 0 0 0 1.7 1l.4 2.5h4l.4-2.5a8 8 0 0 0 1.7-1l2.4.5 2-3.5L19.4 15z" />
        </svg>
      );
    case 'rocket':
      return (
        <svg {...common} aria-hidden="true">
          {title ? <title>{title}</title> : null}
          <path d="M5 19c3 0 6-2 7-5 0-6 5-9 7-9-1 2-3 7-3 7-3 2-6 7-11 7z" />
          <path d="M9 15l-4 4" />
          <path d="M14 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4z" />
        </svg>
      );
    case 'restaurant':
      return (
        <svg {...common} aria-hidden="true">
          {title ? <title>{title}</title> : null}
          <path d="M6 3v8M10 3v8M8 3v8" />
          <path d="M6 11c0 5 2 10 2 10s2-5 2-10" />
          <path d="M16 3v8c0 2-2 2-2 4v6" />
          <path d="M18 3v8" />
        </svg>
      );
    case 'run':
      return (
        <svg {...common} aria-hidden="true">
          {title ? <title>{title}</title> : null}
          <path d="M13 5a1.5 1.5 0 1 0-3 0 1.5 1.5 0 0 0 3 0z" />
          <path d="M10 22l2-6 3 2 2 4" />
          <path d="M7 14l4-3 3 1 2-3" />
          <path d="M6 22l2-6" />
        </svg>
      );
    default:
      return (
        <svg {...common} aria-hidden="true">
          {title ? <title>{title}</title> : null}
          <path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" />
        </svg>
      );
  }
}

