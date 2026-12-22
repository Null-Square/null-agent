import type { AIChatConfig } from '@/types/chat';

export interface ConfigState {
  value: AIChatConfig;
}

export type ConfigAction = { type: 'config/setUsage'; payload: AIChatConfig['usage'] };

export const initialConfigState: ConfigState = { value: {} };

export const configReducer = (
  state: ConfigState = initialConfigState,
  action: ConfigAction
): ConfigState => {
  switch (action.type) {
    case 'config/setUsage': {
      // An event tells only a part of it. What it leaves open stays as it was.
      const told = Object.fromEntries(Object.entries(action.payload ?? {}).filter(([, value]) => value !== undefined));
      return { ...state, value: { ...state.value, usage: { ...state.value.usage, ...told } } };
    }
    default:
      return state;
  }
};
