/** The chat page is the assistant at full size, so its launcher stays away there. */
export const shouldRenderAssistantPanel = (pathname: string): boolean => !pathname.startsWith('/chat');
