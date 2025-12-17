type MdastNode = {
  type?: string;
  children?: MdastNode[];
  spread?: boolean;
  data?: {
    hProperties?: Record<string, unknown>;
  };
};

const appendClassName = (value: unknown, cls: string) => {
  if (!value) return cls;
  if (Array.isArray(value)) return Array.from(new Set([...value, cls]));
  if (typeof value === 'string') return Array.from(new Set(value.split(/\s+/).filter(Boolean).concat(cls))).join(' ');
  return cls;
};

export function remarkListClasses() {
  return (tree: MdastNode) => {
    const visit = (node: MdastNode) => {
      if (!node || typeof node !== 'object') return;
      if (node.type === 'list' && node.spread) {
        node.data ||= {};
        node.data.hProperties ||= {};
        const hProps = node.data.hProperties as Record<string, unknown>;
        hProps.className = appendClassName(hProps.className, 'md-loose');
      }
      node.children?.forEach(visit);
    };
    visit(tree);
  };
}

