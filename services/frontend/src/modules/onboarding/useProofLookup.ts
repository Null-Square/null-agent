import { useCallback, useEffect, useState } from 'react';
import type { TargetProofMethod } from '@null-ai/contracts';

import { useVerifyTargetMutation } from '@modules/security-ops/api';
import { describeError } from '@shared/lib/apiError';

const LOOK_AGAIN_MS = 10_000;
/** Two minutes of looking: most new DNS records are visible by then. */
const LOOKS = 12;

export interface ProofRequest {
  scopeId: string;
  targetId: string;
  method: TargetProofMethod;
}

/** Looks for a published proof when asked to, and then by itself until it is there or time is up. */
export function useProofLookup() {
  const { mutateAsync } = useVerifyTargetMutation();
  const [message, setMessage] = useState('');
  const [waiting, setWaiting] = useState<{ request: ProofRequest; looksLeft: number } | null>(null);

  const ask = useCallback(
    async (request: ProofRequest): Promise<{ verified: boolean; message: string }> => {
      try {
        return await mutateAsync(request);
      } catch (error) {
        return { verified: false, message: describeError(error) };
      }
    },
    [mutateAsync],
  );

  useEffect(() => {
    if (!waiting) return undefined;
    let current = true;
    const timer = window.setTimeout(() => {
      void ask(waiting.request).then((answer) => {
        // Meanwhile another website or another way to prove it may have been chosen.
        if (!current) return;
        setMessage(answer.message);
        setWaiting(answer.verified || waiting.looksLeft <= 1 ? null : { ...waiting, looksLeft: waiting.looksLeft - 1 });
      });
    }, LOOK_AGAIN_MS);
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [ask, waiting]);

  const look = async (request: ProofRequest): Promise<void> => {
    setWaiting(null);
    const answer = await ask(request);
    setMessage(answer.message);
    setWaiting(answer.verified ? null : { request, looksLeft: LOOKS });
  };

  const stop = useCallback((lastWord = '') => {
    setWaiting(null);
    setMessage(lastWord);
  }, []);

  return { message, isWaiting: waiting !== null, look, stop };
}
