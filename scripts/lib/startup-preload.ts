import type { HtmlTagDescriptor, Plugin } from 'vite';

type Output = {
  type: string;
  facadeModuleId?: string | null;
  fileName: string;
};

/** The HTML parser can fetch main while the tiny routing entry is still downloading. */
export function startupPreloadTags(
  bundle: Record<string, Output> | undefined,
  base: string,
): HtmlTagDescriptor[] {
  const main = Object.values(bundle ?? {}).find(
    (output) => output.type === 'chunk' && output.facadeModuleId?.endsWith('/src/main.ts'),
  );
  return main
    ? [
        {
          tag: 'link',
          attrs: { rel: 'modulepreload', crossorigin: '', href: `${base}${main.fileName}` },
          injectTo: 'head',
        },
      ]
    : [];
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
