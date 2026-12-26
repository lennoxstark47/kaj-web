import { Link } from 'react-router';
import { PageNote } from '../components/notes';
import { useTitle } from '../use-title';

export function NotFound({ what = 'page' }: { what?: 'page' | 'project' | 'issue' | 'rule' }) {
  useTitle('Not found');
  return (
    <PageNote
      title={`This ${what} isn't available`}
      action={
        <Link to="/" className="rounded-4 text-body-md-strong text-brand-600 hover:underline">
          Go to all projects
        </Link>
      }
    >
      It doesn't exist, or you don't have access to it.
    </PageNote>
  );
}
