import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

import { formatPageTitle } from '@shared/lib/pageTitle';

/**
 * Names the browser tab after the record on screen, once it has loaded.
 *
 * Every route already names its tab (`RouteConfig.title`). A record page adds
 * its own name, so ten open tabs, the back button and the browser history say
 * which risk each one is.
 */
export function usePageTitle(title?: string | null): void {
  const { pathname } = useLocation();
  useEffect(() => {
    if (title?.trim()) document.title = formatPageTitle(title);
  }, [title, pathname]);
}
