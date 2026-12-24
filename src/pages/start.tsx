import { useQuery } from '@tanstack/react-query';
import { Navigate } from 'react-router';
import { workspacesQuery } from '../api/queries';
import { LoadProblem, PageNote } from '../components/notes';

/** Opens the first workspace. */
export function Start() {
  const { data, error, refetch } = useQuery(workspacesQuery);
  if (data?.[0]) return <Navigate to={`/w/${data[0].slug}/home`} replace />;
  if (error) return <LoadProblem error={error} retry={() => void refetch()} />;
  if (!data) return null;
  return (
    <PageNote title="You're not in a workspace yet">
      Ask your team's admin to invite you, then open the link they send.
    </PageNote>
  );
}
