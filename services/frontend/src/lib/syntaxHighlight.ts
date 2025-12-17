export type CodeToken = { text: string; className?: string };

const JS_TS_KEYWORDS = [
  'as',
  'async',
  'await',
  'break',
  'case',
  'catch',
  'class',
  'const',
  'continue',
  'default',
  'delete',
  'do',
  'else',
  'enum',
  'export',
  'extends',
  'false',
  'finally',
  'for',
  'from',
  'function',
  'if',
  'implements',
  'import',
  'in',
  'instanceof',
  'interface',
  'let',
  'new',
  'null',
  'private',
  'protected',
  'public',
  'readonly',
  'return',
  'static',
  'super',
  'switch',
  'this',
  'throw',
  'true',
  'try',
  'type',
  'typeof',
  'undefined',
  'var',
  'void',
  'while',
  'with',
  'yield',
];

const PY_KEYWORDS = [
  'and',
  'as',
  'assert',
  'async',
  'await',
  'break',
  'class',
  'continue',
  'def',
  'del',
  'elif',
  'else',
  'except',
  'False',
  'finally',
  'for',
  'from',
  'global',
  'if',
  'import',
  'in',
  'is',
  'lambda',
  'None',
  'nonlocal',
  'not',
  'or',
  'pass',
  'raise',
  'return',
  'True',
  'try',
  'while',
  'with',
  'yield',
];

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function highlightCode(code: string, language?: string): CodeToken[] {
  const lang = (language || '').toLowerCase();
  const keywords =
    lang === 'py' || lang === 'python'
      ? PY_KEYWORDS
      : lang === 'js' || lang === 'jsx' || lang === 'ts' || lang === 'tsx'
        ? JS_TS_KEYWORDS
        : [];

  const keywordGroup = keywords.length ? `\\b(?:${keywords.map(escapeRegex).join('|')})\\b` : '(?!)';

  const tokenRegex = new RegExp(
    [
      '(\\/\\*[\\s\\S]*?\\*\\/)', // block comment
      '(\\/\\/[^\\n]*)', // line comment
      '(#[^\\n]*)', // hash comment
      '(`(?:\\\\.|[^`\\\\])*`)', // template string
      "('(?:\\\\.|[^'\\\\])*')", // single string
      '("(?:\\\\.|[^"\\\\])*")', // double string
      '(\\b\\d+(?:\\.\\d+)?\\b)', // number
      `(${keywordGroup})`, // keyword
    ].join('|'),
    'g'
  );

  const out: CodeToken[] = [];
  let lastIndex = 0;
  for (const match of code.matchAll(tokenRegex)) {
    const index = match.index ?? 0;
    if (index > lastIndex) out.push({ text: code.slice(lastIndex, index) });

    const value = match[0] || '';
    const className =
      match[1] || match[2] || match[3]
        ? 'text-[#637777]'
        : match[4] || match[5] || match[6]
          ? 'text-[#ecc48d]'
          : match[7]
            ? 'text-[#f78c6c]'
            : match[8]
              ? 'text-[#82aaff]'
              : undefined;

    out.push({ text: value, className });
    lastIndex = index + value.length;
  }

  if (lastIndex < code.length) out.push({ text: code.slice(lastIndex) });
  return out;
}

