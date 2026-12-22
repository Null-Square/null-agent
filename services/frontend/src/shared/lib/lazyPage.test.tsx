import { render, screen } from '@testing-library/react';
import { Component, Suspense, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { lazyPage } from './lazyPage';

class Catch extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? <p>failed</p> : this.props.children;
  }
}

const show = (load: () => Promise<{ default: () => ReactNode }>) => {
  const Page = lazyPage(load);
  render(
    <Catch>
      <Suspense fallback={<p>opening</p>}>
        <Page />
      </Suspense>
    </Catch>,
  );
};

const gone = () => Promise.reject(new TypeError('Failed to fetch dynamically imported module'));
const serverSends = (script: string) =>
  vi.stubGlobal('fetch', vi.fn(async () => new Response(`<html><head><script type="module" src="${script}"></script></head></html>`)));

describe('lazyPage', () => {
  const reload = vi.fn();
  let script: HTMLScriptElement;

  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('location', { ...window.location, reload });
    script = document.createElement('script');
    script.type = 'module';
    script.setAttribute('src', '/static/index-old.js');
    document.head.append(script);
  });

  afterEach(() => {
    script.remove();
    reload.mockClear();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('shows the page once it is there', async () => {
    show(async () => ({ default: () => <p>the page</p> }));
    expect(await screen.findByText('the page')).toBeInTheDocument();
  });

  it('starts the new build when an update took the file away', async () => {
    serverSends('/static/index-new.js');
    show(gone);
    await vi.waitFor(() => expect(reload).toHaveBeenCalledOnce());
    expect(screen.getByText('opening')).toBeInTheDocument();
  });

  it('fails, and does not reload over and over, when the server has the same build', async () => {
    serverSends('/static/index-old.js');
    show(gone);
    expect(await screen.findByText('failed')).toBeInTheDocument();
    expect(reload).not.toHaveBeenCalled();
  });

  it('fails when the server does not answer', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))));
    show(gone);
    expect(await screen.findByText('failed')).toBeInTheDocument();
    expect(reload).not.toHaveBeenCalled();
  });
});
