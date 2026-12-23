/**
 * The page of the assistant has it at full size already, and the workbench belongs to another agent and
 * fills the window. Every other page has the assistant beside it.
 */
export const shouldRenderAssistantPanel = (pathname: string): boolean =>
  !pathname.startsWith('/chat') && !/^\/runs\/[^/]+\/workbench\/?$/u.test(pathname);
