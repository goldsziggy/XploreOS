/** Built-in desk apps that follow each child's allow list. */
export const SHELL_APP_SLUGS = {
  finder: 'finder',
  storyWriter: 'story-writer',
  paint: 'paint',
  mail: 'clubhouse-mail',
} as const;

export type ShellAppSlug = (typeof SHELL_APP_SLUGS)[keyof typeof SHELL_APP_SLUGS];

export const SHELL_APP_SLUG_LIST: ShellAppSlug[] = Object.values(SHELL_APP_SLUGS);

export function isShellAppSlug(slug: string): slug is ShellAppSlug {
  return (SHELL_APP_SLUG_LIST as string[]).includes(slug);
}
