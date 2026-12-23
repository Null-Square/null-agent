import type { AIChatConfig } from '@/types/chat';
import type { ConfigAction } from '../slices/configSlice';

export const setUsage = (usage: AIChatConfig['usage']): ConfigAction => ({
  type: 'config/setUsage',
  payload: usage,
});
