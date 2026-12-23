import { useEffect, useState } from 'react';

/**
 * An address in this page for a file that is fetched with the session of its reader. It is given back
 * when nothing shows the file any more.
 */
export function useObjectUrl(load: (() => Promise<Blob>) | null | undefined): { url: string | null; failed: boolean } {
  const [state, setState] = useState<{ url: string | null; failed: boolean }>({ url: null, failed: false });

  useEffect(() => {
    setState({ url: null, failed: false });
    if (!load) return undefined;
    let current = true;
    let url: string | null = null;
    load().then(
      (blob) => {
        if (!current) return;
        url = URL.createObjectURL(blob);
        setState({ url, failed: false });
      },
      () => {
        if (current) setState({ url: null, failed: true });
      },
    );
    return () => {
      current = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [load]);

  return state;
}
