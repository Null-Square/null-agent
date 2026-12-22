import { useNavigate } from 'react-router-dom';
import {
  useDeleteAutomationMutation,
  useRunAutomationNowMutation,
  useToggleAutomationMutation,
} from '@/modules/security-ops/api';
import type { Automation } from '@/modules/security-ops/types';
import { useAppPaths } from '@shared/contexts/AppPathContext';
import { toApiError } from '@shared/lib/apiError';
import { confirmAction } from '@shared/services/confirmAction';
import { toastService } from '@shared/services/toastService';

const reasonOf = (error: unknown): string => {
  const { userMessage, message } = toApiError(error);
  return userMessage ?? message;
};

/** What can be done to an automation, the same from the list and from its page. */
export const useAutomationActions = () => {
  const navigate = useNavigate();
  const paths = useAppPaths();
  const runNow = useRunAutomationNowMutation();
  const toggle = useToggleAutomationMutation();
  const remove = useDeleteAutomationMutation();

  return {
    isStarting: (id: string) => runNow.isPending && runNow.variables === id,
    start: ({ id }: Automation) =>
      runNow.mutate(id, {
        onSuccess: ({ run }) =>
          toastService.success('Assessment started', {
            action: { label: 'Open', onClick: () => navigate(paths.runDetail(run.id)) },
          }),
        onError: (error) => toastService.error('Could not start the assessment', reasonOf(error)),
      }),

    isToggling: (id: string) => toggle.isPending && toggle.variables === id,
    toggle: ({ id, isActive }: Automation) =>
      toggle.mutate(id, {
        onSuccess: () => toastService.success(isActive ? 'Automation paused' : 'Automation resumed'),
        onError: (error) => toastService.error('Could not change this automation', reasonOf(error)),
      }),

    remove: async ({ id, name }: Automation) => {
      const confirmed = await confirmAction({
        title: 'Delete this automation?',
        description: `"${name}" stops starting assessments. The assessments it already ran stay.`,
        confirmLabel: 'Delete automation',
      });
      if (!confirmed) return;
      remove.mutate(id, {
        onSuccess: () => {
          toastService.success('Automation deleted');
          navigate(paths.automationsList);
        },
        onError: (error) => toastService.error('Could not delete this automation', reasonOf(error)),
      });
    },
  };
};
