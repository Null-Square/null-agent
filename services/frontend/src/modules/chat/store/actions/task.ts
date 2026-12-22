import type { TaskSummary } from '@/types/chat';
import type { TaskAction } from '../slices/taskSlice';

export const setTask = (task?: TaskSummary): TaskAction => ({
  type: 'task/set',
  payload: task,
});

export const clearTask = (): TaskAction => ({
  type: 'task/clear',
});
