import { useState, type FormEvent } from 'react';
import { Button, Input, Modal, ModalContent, ModalFooter, Textarea } from '@null-ai/design-tokens/ui';

import { useCreateScopeAccessMaterialMutation, useUpdateScopeAccessMaterialMutation } from '@/modules/security-ops/api';
import type { AccessMaterialInput, AccessMaterialKind, ScopeAccessMaterial } from '@/modules/security-ops/types';
import { describeError } from '@shared/lib/apiError';
import { Field, FormError } from '@shared/ui/FormField';

interface AccessMaterialEditorModalProps {
  onClose: () => void;
  scopeId: string;
  kind: AccessMaterialKind;
  /** The entry to change. Without it, the form adds a new one. */
  material?: ScopeAccessMaterial;
}

interface KindForm {
  noun: string;
  /** What the entry is called, where that is not fixed by its kind. */
  name?: { label: string; placeholder: string };
  secret: { label: string; placeholder?: string };
}

const FORMS: Record<AccessMaterialKind, KindForm> = {
  login_credential: {
    noun: 'sign-in',
    name: { label: 'Username or email', placeholder: 'tester@example.com' },
    secret: { label: 'Password' },
  },
  custom_header: {
    noun: 'header',
    name: { label: 'Header', placeholder: 'Authorization' },
    secret: { label: 'Value', placeholder: 'Bearer …' },
  },
  bearer_token: { noun: 'bearer token', secret: { label: 'Token' } },
  cookie_session: {
    noun: 'session cookie',
    secret: { label: 'Cookie header', placeholder: 'session=…' },
  },
};

const toInput = (kind: AccessMaterialKind, name: string, secret: string | undefined): AccessMaterialInput => {
  switch (kind) {
    case 'login_credential': return { kind, username: name, password: secret };
    case 'custom_header': return { kind, headerName: name, headerValue: secret };
    case 'bearer_token': return { kind, token: secret };
    case 'cookie_session': return { kind, cookieHeader: secret };
  }
};

const parseHosts = (value: string): string[] =>
  value.split(/[,\s]+/).filter((host) => host.length > 0);

/** Adds or changes one login or header. The stored secret never comes back, so an empty one means "keep it". */
export function AccessMaterialEditorModal({ onClose, scopeId, kind, material }: AccessMaterialEditorModalProps) {
  const { noun, name: nameForm, secret: secretForm } = FORMS[kind];
  const create = useCreateScopeAccessMaterialMutation();
  const update = useUpdateScopeAccessMaterialMutation();

  const [name, setName] = useState(material?.username ?? material?.headerName ?? '');
  const [secret, setSecret] = useState('');
  const [hosts, setHosts] = useState(material?.appliesToHosts.join(', ') ?? '');
  const [notes, setNotes] = useState(material?.notes ?? '');

  const canSubmit = Boolean((!nameForm || name.trim()) && (material || secret.trim()));
  const { error, isPending } = material ? update : create;

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const input = {
      ...toInput(kind, name.trim(), secret.trim() || undefined),
      notes: notes.trim(),
      appliesToHosts: parseHosts(hosts),
    };
    if (material) {
      update.mutate({ scopeId, materialId: material.id, input }, { onSuccess: onClose });
    } else {
      create.mutate({ scopeId, input }, { onSuccess: onClose });
    }
  };

  return (
    <Modal isOpen onClose={onClose} title={material ? `Edit ${noun}` : `Add a ${noun}`} size="md">
      <form onSubmit={handleSubmit}>
        <ModalContent>
          <div className="grid gap-6 sm:grid-cols-2">
            {nameForm ? (
              <Field label={nameForm.label}>
                {(id) => (
                  <Input
                    id={id}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={nameForm.placeholder}
                    autoComplete="off"
                    autoFocus
                  />
                )}
              </Field>
            ) : null}

            <Field label={secretForm.label} hint={material ? 'Leave it empty to keep the one that is stored.' : undefined}>
              {(id) => (
                <Input
                  id={id}
                  type="password"
                  value={secret}
                  onChange={(e) => setSecret(e.target.value)}
                  placeholder={material ? '••••••••' : secretForm.placeholder}
                  autoComplete="new-password"
                  autoFocus={!nameForm}
                />
              )}
            </Field>
          </div>

          <Field label="Only for these hosts (optional)" hint="Separate several with a comma. Without any, it is used for the whole scope.">
            {(id) => (
              <Input
                id={id}
                value={hosts}
                onChange={(e) => setHosts(e.target.value)}
                placeholder="app.example.com, *.example.com"
              />
            )}
          </Field>

          <Field label="Notes (optional)">
            {(id) => (
              <Textarea
                id={id}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="An account with the editor role. Sign in at /admin."
              />
            )}
          </Field>

          <FormError>{error ? describeError(error) : null}</FormError>
        </ModalContent>

        <ModalFooter>
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={!canSubmit} loading={isPending}>
            {material ? 'Save changes' : `Add ${noun}`}
          </Button>
        </ModalFooter>
      </form>
    </Modal>
  );
}
