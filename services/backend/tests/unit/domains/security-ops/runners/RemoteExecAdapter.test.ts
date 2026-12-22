import { describe, expect, it, vi } from 'vitest';
import { RemoteExecAdapter, RunnerTimeoutError, RunnerDisconnectedError } from '@/domains/security-ops/runners/RemoteExecAdapter';
import { RunnerConnectionRegistry } from '@/domains/security-ops/runners/RunnerConnectionRegistry';
import { connectFakeRunner } from '../../../helpers/fakeRunner.helper';

describe('RemoteExecAdapter.exec()', () => {
  it('resolves with stdout/stderr/exitCode on clean exit', async () => {
    const registry = new RunnerConnectionRegistry();
    const runner = connectFakeRunner(registry);
    const adapter = new RemoteExecAdapter(registry);

    const promise = adapter.exec({ runnerId: 'runner-1', sessionId: 's1', cmd: 'echo hi' });
    const { requestId } = runner.lastRequest();

    runner.say({ type: 'stdout', requestId, sessionId: 's1', data: 'hi\n' });
    runner.say({ type: 'exit', requestId, sessionId: 's1', code: 0 });

    const result = await promise;
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toBe('hi\n');
    expect(result.stderr).toBe('');
  });

  it('accumulates multiple stdout chunks', async () => {
    const registry = new RunnerConnectionRegistry();
    const runner = connectFakeRunner(registry);
    const adapter = new RemoteExecAdapter(registry);

    const promise = adapter.exec({ runnerId: 'runner-1', sessionId: 's1', cmd: 'cat file' });
    const { requestId } = runner.lastRequest();

    runner.say({ type: 'stdout', requestId, data: 'part1' });
    runner.say({ type: 'stdout', requestId, data: 'part2' });
    runner.say({ type: 'exit', requestId, code: 0 });

    const result = await promise;
    expect(result.stdout).toBe('part1part2');
  });

  it('calls onStdout/onStderr callbacks per chunk', async () => {
    const registry = new RunnerConnectionRegistry();
    const runner = connectFakeRunner(registry);
    const adapter = new RemoteExecAdapter(registry);

    const chunks: string[] = [];
    const errChunks: string[] = [];

    const promise = adapter.exec({
      runnerId: 'runner-1', sessionId: 's1', cmd: 'cmd',
      onStdout: (c) => chunks.push(c),
      onStderr: (c) => errChunks.push(c),
    });
    const { requestId } = runner.lastRequest();

    runner.say({ type: 'stdout', requestId, data: 'a' });
    runner.say({ type: 'stderr', requestId, data: 'e' });
    runner.say({ type: 'exit', requestId, code: 0 });

    await promise;
    expect(chunks).toEqual(['a']);
    expect(errChunks).toEqual(['e']);
  });

  it('keeps what a command printed before the runner cut it off', async () => {
    const registry = new RunnerConnectionRegistry();
    const runner = connectFakeRunner(registry);
    const adapter = new RemoteExecAdapter(registry);

    const promise = adapter.exec({ runnerId: 'runner-1', sessionId: 's1', cmd: 'nmap', timeoutMs: 1000 });
    runner.say({ type: 'stdout', data: '22/tcp open' });
    runner.say({ type: 'exit', code: 1, timedOut: true });

    await expect(promise).resolves.toMatchObject({ stdout: '22/tcp open', exitCode: 1, timedOut: true });
  });

  it('gives up on a runner that does not even report that it cut the command off', async () => {
    vi.useFakeTimers();
    const registry = new RunnerConnectionRegistry();
    const runner = connectFakeRunner(registry);
    const adapter = new RemoteExecAdapter(registry);
    const settled = vi.fn();

    const promise = adapter.exec({ runnerId: 'runner-1', sessionId: 's1', cmd: 'sleep', timeoutMs: 1000 });
    void promise.catch(settled);
    const { requestId } = runner.lastRequest();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(10_000);

    await expect(promise).rejects.toThrow(RunnerTimeoutError);
    expect(runner.lastRequest()).toEqual({ type: 'exec_cancel', requestId, sessionId: 's1' });
    vi.useRealTimers();
  });

  it('rejects with RunnerDisconnectedError when runner disconnects mid-exec', async () => {
    const registry = new RunnerConnectionRegistry();
    const runner = connectFakeRunner(registry);
    const adapter = new RemoteExecAdapter(registry);

    const promise = adapter.exec({ runnerId: 'runner-1', sessionId: 's1', cmd: 'slow', timeoutMs: 30_000 });
    runner.loseConnection();

    await expect(promise).rejects.toThrow(RunnerDisconnectedError);
  });

  it('rejects with error message on error type message', async () => {
    const registry = new RunnerConnectionRegistry();
    const runner = connectFakeRunner(registry);
    const adapter = new RemoteExecAdapter(registry);

    const promise = adapter.exec({ runnerId: 'runner-1', sessionId: 's1', cmd: 'bad' });
    const { requestId } = runner.lastRequest();

    runner.say({ type: 'error', requestId, message: 'disk full' });

    await expect(promise).rejects.toThrow('disk full');
  });

  it('sends timeoutMs in exec message to runner', async () => {
    const registry = new RunnerConnectionRegistry();
    const runner = connectFakeRunner(registry);
    const adapter = new RemoteExecAdapter(registry);

    const promise = adapter.exec({ runnerId: 'runner-1', sessionId: 's1', cmd: 'nmap', timeoutMs: 5000 });
    const sent = runner.lastRequest();

    expect(sent.type).toBe('exec');
    expect(sent.timeoutMs).toBe(5000);
    expect(sent.command).toBe('nmap');

    // Settle the promise
    runner.say({ type: 'exit', requestId: sent.requestId, code: 0 });
    await promise;
  });

  it('sends a run-scoped workspaceKey without replacing session identity', async () => {
    const registry = new RunnerConnectionRegistry();
    const runner = connectFakeRunner(registry);
    const adapter = new RemoteExecAdapter(registry);

    const promise = adapter.exec({
      runnerId: 'runner-1',
      sessionId: 'phase-session-1',
      workspaceKey: 'run-run-1',
      cmd: 'pwd',
      timeoutMs: 5000,
    });
    const sent = runner.lastRequest();

    expect(sent.type).toBe('exec');
    expect(sent.sessionId).toBe('phase-session-1');
    expect(sent.workspaceKey).toBe('run-run-1');

    runner.say({ type: 'exit', requestId: sent.requestId, code: 0 });
    await promise;
  });

  it('isolates concurrent exec requests by requestId', async () => {
    const registry = new RunnerConnectionRegistry();
    const runner = connectFakeRunner(registry);
    const adapter = new RemoteExecAdapter(registry);

    const p1 = adapter.exec({ runnerId: 'runner-1', sessionId: 's1', cmd: 'cmd1', timeoutMs: 30_000 });
    const req1 = runner.lastRequest().requestId;
    const p2 = adapter.exec({ runnerId: 'runner-1', sessionId: 's1', cmd: 'cmd2', timeoutMs: 30_000 });
    const req2 = runner.lastRequest().requestId;

    expect(req1).not.toBe(req2);

    runner.say({ type: 'stdout', requestId: req2, data: 'two' });
    runner.say({ type: 'exit', requestId: req2, code: 0 });
    runner.say({ type: 'stdout', requestId: req1, data: 'one' });
    runner.say({ type: 'exit', requestId: req1, code: 0 });

    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1.stdout).toBe('one');
    expect(r2.stdout).toBe('two');
  });

  it('ends the command on the runner when nobody waits for it any more', async () => {
    const registry = new RunnerConnectionRegistry();
    const runner = connectFakeRunner(registry);
    const adapter = new RemoteExecAdapter(registry);
    const controller = new AbortController();

    const promise = adapter.exec({
      runnerId: 'runner-1', sessionId: 's1', cmd: 'slow',
      timeoutMs: 30_000, signal: controller.signal,
    });
    const { requestId } = runner.lastRequest();
    controller.abort('cancelled');

    await expect(promise).rejects.toThrow('cancelled');
    expect(runner.lastRequest()).toEqual({ type: 'exec_cancel', requestId, sessionId: 's1' });
  });

  it('does not start a command that was given up already', async () => {
    const registry = new RunnerConnectionRegistry();
    const runner = connectFakeRunner(registry);
    const adapter = new RemoteExecAdapter(registry);

    const promise = adapter.exec({
      runnerId: 'runner-1', sessionId: 's1', cmd: 'late', signal: AbortSignal.abort('stopped'),
    });

    await expect(promise).rejects.toThrow('stopped');
    expect(runner.fake.sent).toEqual([]);
  });
});

describe('RemoteExecAdapter.readFile()', () => {
  it('returns buffer from base64 encoded content', async () => {
    const registry = new RunnerConnectionRegistry();
    const runner = connectFakeRunner(registry);
    const adapter = new RemoteExecAdapter(registry);

    const promise = adapter.readFile({ runnerId: 'runner-1', sessionId: 's1', path: 'report.txt', timeoutMs: 5000 });
    const sent = runner.lastRequest();

    expect(sent.type).toBe('file_read');
    expect(sent.path).toBe('report.txt');

    runner.say({
      type: 'file_read_result',
      requestId: sent.requestId,
      contentBase64: Buffer.from('hello').toString('base64'),
    });

    const buf = await promise;
    expect(buf.toString('utf-8')).toBe('hello');
  });

  it('throws on error response', async () => {
    const registry = new RunnerConnectionRegistry();
    const runner = connectFakeRunner(registry);
    const adapter = new RemoteExecAdapter(registry);

    const promise = adapter.readFile({ runnerId: 'runner-1', sessionId: 's1', path: 'missing.txt', timeoutMs: 5000 });
    const { requestId } = runner.lastRequest();

    runner.say({ type: 'error', requestId, message: 'file not found' });
    await expect(promise).rejects.toThrow('file not found');
  });
});

describe('RemoteExecAdapter.writeFile()', () => {
  it('sends utf8 content and resolves on ack', async () => {
    const registry = new RunnerConnectionRegistry();
    const runner = connectFakeRunner(registry);
    const adapter = new RemoteExecAdapter(registry);

    const promise = adapter.writeFile({ runnerId: 'runner-1', sessionId: 's1', path: 'out.txt', content: 'data', timeoutMs: 5000 });
    const sent = runner.lastRequest();

    expect(sent.type).toBe('file_write');
    expect(sent.contentEncoding).toBe('utf8');

    runner.say({ type: 'file_write_ack', requestId: sent.requestId });
    await expect(promise).resolves.toBeUndefined();
  });

  it('sends Buffer as base64', async () => {
    const registry = new RunnerConnectionRegistry();
    const runner = connectFakeRunner(registry);
    const adapter = new RemoteExecAdapter(registry);

    const buf = Buffer.from('binary');
    const promise = adapter.writeFile({ runnerId: 'runner-1', sessionId: 's1', path: 'bin.bin', content: buf, timeoutMs: 5000 });
    const sent = runner.lastRequest();

    expect(sent.contentEncoding).toBe('base64');
    expect(sent.content).toBe(buf.toString('base64'));

    runner.say({ type: 'file_write_ack', requestId: sent.requestId });
    await promise;
  });
});

describe('RemoteExecAdapter.browserAction()', () => {
  it('sends browser_action requests and returns data payloads', async () => {
    const registry = new RunnerConnectionRegistry();
    const runner = connectFakeRunner(registry);
    const adapter = new RemoteExecAdapter(registry);

    const promise = adapter.browserAction({
      runnerId: 'runner-1',
      sessionId: 's1',
      workspaceKey: 'run-1',
      action: 'screenshot',
      payload: { action: 'screenshot', label: 'proof' },
      scopeBoundary: {
        rulesDigest: 'a'.repeat(64),
        roots: [{ type: 'domain', value: 'example.com' }],
        exclusions: [{ type: 'domain', value: 'billing.example.com' }],
      },
      timeoutMs: 5000,
    });
    const sent = runner.lastRequest();

    expect(sent).toEqual(expect.objectContaining({
      type: 'browser_action',
      sessionId: 's1',
      workspaceKey: 'run-1',
      action: 'screenshot',
      payload: { action: 'screenshot', label: 'proof' },
      scopeBoundary: {
        rulesDigest: 'a'.repeat(64),
        roots: [{ type: 'domain', value: 'example.com' }],
        exclusions: [{ type: 'domain', value: 'billing.example.com' }],
      },
    }));

    runner.say({
      type: 'browser_action_result',
      requestId: sent.requestId,
      data: {
        success: true,
        action: 'screenshot',
        artifact_path: '/workspace/.artifacts/browser/screenshots/proof.png',
      },
    });

    await expect(promise).resolves.toEqual(expect.objectContaining({
      success: true,
      action: 'screenshot',
      artifact_path: expect.stringContaining('/workspace/.artifacts/browser/screenshots/'),
    }));
  });
});

describe('RemoteExecAdapter.fetchArtifacts()', () => {
  it('accumulates artifact messages and resolves on artifact_done', async () => {
    const registry = new RunnerConnectionRegistry();
    const runner = connectFakeRunner(registry);
    const adapter = new RemoteExecAdapter(registry);

    const promise = adapter.fetchArtifacts({ runnerId: 'runner-1', sessionId: 's1', paths: ['.artifacts'], timeoutMs: 5000 });
    const sent = runner.lastRequest();

    expect(sent.type).toBe('artifact_request');

    const file1 = Buffer.from('report content');
    runner.say({
      type: 'artifact', requestId: sent.requestId,
      path: 'report.txt', content: file1.toString('base64'), contentEncoding: 'base64',
    });
    runner.say({
      type: 'artifact_done', requestId: sent.requestId,
    });

    const files = await promise;
    expect(files.size).toBe(1);
    expect(files.get('report.txt')?.toString('utf-8')).toBe('report content');
  });

  it('sends workspaceKey on artifact fetches', async () => {
    const registry = new RunnerConnectionRegistry();
    const runner = connectFakeRunner(registry);
    const adapter = new RemoteExecAdapter(registry);

    const promise = adapter.fetchArtifacts({
      runnerId: 'runner-1',
      sessionId: 'reporting-session',
      workspaceKey: 'run-run-1',
      paths: ['.artifacts'],
      timeoutMs: 5000,
    });
    const sent = runner.lastRequest();

    expect(sent.type).toBe('artifact_request');
    expect(sent.sessionId).toBe('reporting-session');
    expect(sent.workspaceKey).toBe('run-run-1');

    runner.say({
      type: 'artifact_done',
      requestId: sent.requestId,
    });
    await expect(promise).resolves.toBeInstanceOf(Map);
  });

  it('rejects on runner disconnect during fetch', async () => {
    const registry = new RunnerConnectionRegistry();
    const runner = connectFakeRunner(registry);
    const adapter = new RemoteExecAdapter(registry);

    const promise = adapter.fetchArtifacts({ runnerId: 'runner-1', sessionId: 's1', paths: ['.artifacts'], timeoutMs: 30_000 });
    runner.loseConnection();

    await expect(promise).rejects.toThrow(RunnerDisconnectedError);
  });
});
