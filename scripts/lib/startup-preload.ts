import type { HtmlTagDescriptor, Plugin } from 'vite';

type Output = {
  type: string;
  facadeModuleId?: string | null;
  fileName: string;
  moduleIds?: readonly string[];
  imports?: readonly string[];
  dynamicImports?: readonly string[];
};

/** Preload main and its static closure from the build graph (the same edges used by the manifest). */
export function startupPreloadTags(
  bundle: Record<string, Output> | undefined,
  base: string,
): HtmlTagDescriptor[] {
  const main = Object.values(bundle ?? {}).find(
    (output) =>
      output.type === 'chunk' &&
      (output.facadeModuleId?.endsWith('/src/main.ts') ||
        output.moduleIds?.some((id) => id.endsWith('/src/main.ts'))),
  );
  if (!main) return [];
  const outputs = new Map(Object.values(bundle ?? {}).map((output) => [output.fileName, output]));
  const seen = new Set<string>();
  const tags: HtmlTagDescriptor[] = [];
  const visit = (output: Output): void => {
    if (output.type !== 'chunk' || seen.has(output.fileName)) return;
    seen.add(output.fileName);
    tags.push({
      tag: 'link',
      attrs: { rel: 'modulepreload', crossorigin: '', href: `${base}${output.fileName}` },
      injectTo: 'head',
    });
    for (const file of output.imports ?? []) {
      const dependency = outputs.get(file);
      if (dependency) visit(dependency);
    }
  };
  visit(main);
  return tags;
}

export function startupPreload(): Plugin {
  let base = '/';
  return {
    name: 'startup-preload',
    apply: 'build',
    configResolved(config) {
      base = config.base;
    },
    transformIndexHtml: {
      order: 'post',
      handler: (_html, context) => startupPreloadTags(context.bundle, base),
    },
  };
}
