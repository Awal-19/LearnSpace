import { Navigate, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { useAppPath } from '../../app/basePath';

/**
 * Gracefully redirects legacy /documents, /study, and /chat bookmarks/links
 * into the unified /assistant workspace while preserving view, document, deck,
 * conversation, and route state.
 */
export function LegacyAssistantRedirect({ target }: { target: 'documents' | 'study' | 'chat' }) {
  const path = useAppPath();
  const { documentId, conversationId } = useParams<{
    documentId?: string;
    conversationId?: string;
  }>();
  const [searchParams] = useSearchParams();
  const location = useLocation();

  if (target === 'documents') {
    const params = new URLSearchParams();
    params.set('view', 'documents');
    if (documentId) params.set('doc', documentId);
    return <Navigate to={path(`/assistant?${params.toString()}`)} state={location.state} replace />;
  }

  if (target === 'study') {
    const rawTab = searchParams.get('tab');
    const deckId = searchParams.get('deckId');
    const params = new URLSearchParams();
    params.set('view', rawTab === 'quizzes' ? 'quizzes' : 'flashcards');
    if (deckId && rawTab !== 'quizzes') params.set('deckId', deckId);
    return <Navigate to={path(`/assistant?${params.toString()}`)} state={location.state} replace />;
  }

  // Legacy /chat and /chat/:conversationId
  const next = conversationId ? `/assistant/${conversationId}` : '/assistant';
  return <Navigate to={path(next)} state={location.state} replace />;
}
