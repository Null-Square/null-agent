import { notificationAppService } from '@/app/services/platform/notifications/notificationAppService';
import { modelAppService } from '@/app/services/platform/models/modelAppService';
import { profileAppService } from '@/app/services/platform/profiles/profileAppService';

const buildPlatformKernel = () => ({
  notifications: notificationAppService,
  models: modelAppService,
  profiles: profileAppService,
});

export type PlatformKernel = ReturnType<typeof buildPlatformKernel>;

export const createPlatformKernel = (overrides: Partial<PlatformKernel> = {}): PlatformKernel => ({
  ...buildPlatformKernel(),
  ...overrides,
});
