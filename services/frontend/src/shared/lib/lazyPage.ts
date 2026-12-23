import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

const scriptOf = (doc: Document): string | null | undefined =>
  doc.querySelector('script[type="module"][src]')?.getAttribute('src');

/** Whether the web server hands out another build of the app than the one this tab runs. */
const serverHasOtherBuild = async (): Promise<boolean> => {
  try {
    const page = await fetch('/', { cache: 'no-store' });
    if (!page.ok) return false;
    const theirs = scriptOf(new DOMParser().parseFromString(await page.text(), 'text/html'));
    return Boolean(theirs) && theirs !== scriptOf(document);
  } catch {
    return false;
  }
};

/**
 * A page that is loaded when it is first opened.
 *
 * An update of Null AI replaces the files of the old build, so a tab that was open meanwhile cannot
 * load a page it has not shown yet. Such a tab starts the new build at the same address instead of
 * showing an error. Any other failure stays a failure.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- what React.lazy itself accepts
export const lazyPage = <T extends ComponentType<any>>(
  load: () => Promise<{ default: T }>,
): LazyExoticComponent<T> =>
  lazy(async () => {
    try {
      return await load();
    } catch (error) {
      if (!(await serverHasOtherBuild())) throw error;
      window.location.reload();
      return new Promise<never>(() => {});
    }
  });
