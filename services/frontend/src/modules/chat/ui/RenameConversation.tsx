import { useState, type FormEvent } from 'react';
import { Button, Input, Modal, ModalContent, ModalFooter } from '@null-ai/design-tokens/ui';
import { useRenameAssistantChatSessionMutation } from '@modules/chat/api';
import { describeError } from '@shared/lib/apiError';
import { Field, FormError } from '@shared/ui/FormField';

export function RenameConversation({ conversation, onClose }: {
  conversation: { id: string; title: string };
  onClose: () => void;
}) {
  const { mutateAsync, isPending, error } = useRenameAssistantChatSessionMutation();
  const [title, setTitle] = useState(conversation.title);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    await mutateAsync({ sessionId: conversation.id, title: title.trim() }).then(onClose, () => undefined);
  };

  return (
    <Modal isOpen onClose={onClose} title="Rename this conversation" size="sm">
      <form onSubmit={(event) => void save(event)}>
        <ModalContent>
          <Field label="Name">
            {(id) => <Input id={id} value={title} maxLength={255} onChange={(event) => setTitle(event.target.value)} />}
          </Field>
          <FormError>{error ? describeError(error) : null}</FormError>
        </ModalContent>
        <ModalFooter>
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={isPending} disabled={!title.trim()}>Save</Button>
        </ModalFooter>
      </form>
    </Modal>
  );
}
