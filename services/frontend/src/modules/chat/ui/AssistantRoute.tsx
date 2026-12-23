import { useSearchParams } from 'react-router-dom';
import ErrorBoundary from '@shared/ui/ErrorBoundary';
import { AssistantPage } from './AssistantPage';
import { ConversationPage } from './ConversationPage';

/** `/chat` lists the conversations, `/chat?session=…` is one of them. */
export default function AssistantRoute() {
  const [searchParams] = useSearchParams();
  const sessionId = searchParams.get('session')?.trim();
  return <ErrorBoundary>{sessionId ? <ConversationPage key={sessionId} sessionId={sessionId} /> : <AssistantPage />}</ErrorBoundary>;
}
