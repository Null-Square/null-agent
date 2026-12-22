/** Why an assessment has not started yet, and whether something has to be done about it. */
export const queuedReasonLabel = (reason: string | null | undefined): string => {
  switch (reason) {
    case 'waiting_for_plan_slot':
      return 'As many assessments as allowed at the same time are running. This one starts by itself when one of them is done.';
    case 'preparing_secure_environment':
      return 'It is being prepared and starts in a moment.';
    case 'launch_recovered':
      return 'The first start was interrupted. It is started again by itself.';
    case 'unable_to_schedule_safely':
      return 'It needs more memory than this computer has.';
    default:
      return 'This computer is busy. It starts by itself as soon as there is room for it.';
  }
};
