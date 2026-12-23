import { useState, type FormEvent, type ReactNode } from 'react';
import { Button, Code, Input, Modal, ModalContent, ModalFooter } from '@null-ai/design-tokens/ui';
import {
  isDomainName,
  networkTargetKind,
  normalizeVerificationDomain,
  proofCoversSubdomains,
} from '@null-ai/contracts';

import type { PendingTarget } from '@/modules/scopes/model/scopeDraft';
import { Field, FormError } from '@shared/ui/FormField';

/**
 * A form, not a write: it stages the target and closes. The page's Save is the one place where the
 * boundary changes, and the one place that asks for the authorization statement.
 */
interface AddTargetModalProps {
  open: boolean;
  existingTargets?: Array<{ type: string; value: string; verified?: boolean; verificationMethod?: string | null }>;
  onAdd: (target: Omit<PendingTarget, 'key'>) => void;
  onClose: () => void;
}

type Reading =
  | { target: Omit<PendingTarget, 'key'>; note: ReactNode }
  | { problem: string };

/**
 * Names that differ here belong to different domains. Names that agree may still do so (`a.co.uk`
 * and `b.co.uk`): only the server has the list that settles it, and it refuses them on Save.
 */
const lastTwoLabels = (domain: string): string => domain.split('.').slice(-2).join('.');

/** What the typed text would add, and what happens to it next. */
const readTarget = (
  typed: string,
  existing: NonNullable<AddTargetModalProps['existingTargets']>,
): Reading => {
  const network = networkTargetKind(typed);
  const looksLikeNetwork = network !== null || /^[\d./]+$/.test(typed.trim());
  if (looksLikeNetwork) {
    const value = typed.trim();
    if (existing.some((target) => target.value === value || target.value === `${value}/32`)) {
      return { problem: `${value} is already a target of this scope.` };
    }
    switch (network) {
      case 'private':
        return {
          target: { type: 'cidr', value },
          note: (
            <>
              A private network needs no proof, but nothing reaches it until you name it in{' '}
              <Code>NULL_AI_PRIVATE_NETWORKS</Code> in the <Code>.env</Code> file and run{' '}
              <Code>docker compose up -d</Code>. Do that first, then save.
            </>
          ),
        };
      case 'address':
        return { target: { type: 'cidr', value }, note: 'You verify it after saving, with a file the address serves.' };
      case 'public_range':
        return {
          problem: 'Nobody can show control of a whole range of public addresses. Add each address on its own, or the domains that point to them.',
        };
      case 'reserved':
        return { problem: 'These addresses are reserved for special use and cannot be tested.' };
      default:
        return { problem: 'This is not a complete IPv4 address or range. Examples: 203.0.113.7 or 192.168.1.0/24.' };
    }
  }

  // A scope holds one domain and names under it, so a single word means a subdomain of that one.
  // Anything with a dot is meant as it is written: `other.org` is not `other.org.example.com`.
  const [root] = existing
    .filter((target) => target.type === 'domain')
    .sort((left, right) => left.value.split('.').length - right.value.split('.').length);
  const host = normalizeVerificationDomain(typed);
  const value = root && !host.includes('.') ? `${host}.${root.value}` : host;
  if (!isDomainName(value)) return { problem: 'Enter a domain like example.com, or an IPv4 address.' };
  if (root && lastTwoLabels(value) !== lastTwoLabels(root.value)) {
    return {
      problem: `${value} is not part of ${lastTwoLabels(root.value)}. Give it a scope of its own, or type a subdomain in full, like api.${root.value}.`,
    };
  }
  if (existing.some((target) => target.value === value)) return { problem: `${value} is already a target of this scope.` };

  const coveredBy = existing.find((target) =>
    target.verified && proofCoversSubdomains(target.verificationMethod) && value.endsWith(`.${target.value}`));
  if (coveredBy) {
    return {
      target: { type: 'domain', value },
      note: `This adds ${value}. The DNS record of ${coveredBy.value} covers it already, so it is verified at once.`,
    };
  }
  return {
    target: { type: 'domain', value },
    note: `This adds ${value}. You verify it after saving, with a DNS record or a file on the site.`,
  };
};

export default function AddTargetModal({ open, ...props }: AddTargetModalProps) {
  return open ? <AddTargetForm {...props} /> : null;
}

function AddTargetForm({ existingTargets = [], onAdd, onClose }: Omit<AddTargetModalProps, 'open'>) {
  const [typed, setTyped] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const reading = typed.trim() ? readTarget(typed, existingTargets) : null;
  const hasDomain = existingTargets.some((target) => target.type === 'domain');

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!reading) return;
    if ('problem' in reading) {
      setProblem(reading.problem);
      return;
    }
    onAdd(reading.target);
    onClose();
  };

  return (
    <Modal isOpen onClose={onClose} title="Add target" size="md">
      <form onSubmit={handleSubmit}>
        <ModalContent className="space-y-6">
          <Field
            label="Domain or IP address"
            hint={hasDomain ? 'A scope holds one domain and the names under it. Give another domain a scope of its own.' : undefined}
          >
            {(id) => (
              <Input
                id={id}
                value={typed}
                onChange={(event) => {
                  setTyped(event.target.value);
                  setProblem(null);
                }}
                placeholder={hasDomain ? 'api, 203.0.113.7 or 192.168.1.0/24' : 'example.com, 203.0.113.7 or 192.168.1.0/24'}
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                aria-invalid={problem !== null}
                autoFocus
              />
            )}
          </Field>

          {reading && 'note' in reading ? (
            <p role="status" className="text-sm leading-relaxed text-foreground">{reading.note}</p>
          ) : null}
          <FormError>{problem}</FormError>
        </ModalContent>

        <ModalFooter>
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={!typed.trim()}>Add target</Button>
        </ModalFooter>
      </form>
    </Modal>
  );
}
