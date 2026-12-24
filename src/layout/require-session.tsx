import { Navigate, Outlet, useLocation } from 'react-router';
import { ApiError } from '../api/client';
import { useMe } from '../api/queries';
import { LoadProblem } from '../components/notes';

export function RequireSession() {
  const me = useMe();
  const { pathname, search } = useLocation();
  if (me.error instanceof ApiError && me.error.status === 401) {
    const next = pathname === '/' ? '' : `?next=${encodeURIComponent(pathname + search)}`;
    return <Navigate to={`/sign-in${next}`} replace />;
  }
  if (me.data) return <Outlet />;
  if (me.error) return <LoadProblem error={me.error} retry={() => void me.refetch()} />;
  return null;
}
