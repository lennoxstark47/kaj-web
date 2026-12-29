import { ImageOff } from 'lucide-react';
import { useState } from 'react';
import { fileAddress } from '../api/files';
import { useAddress } from '../api/queries';
import { usePreview } from './preview';

export const fileIn = (address: string | undefined | null) =>
  address?.startsWith('kajfile:') ? address.slice('kajfile:'.length) : null;

/** A picture that was put in a text. It opens larger, and says so when it isn't there any more. */
export function AttachedImage({ id, alt, still }: { id: string; alt: string; still?: boolean }) {
  const { workspace } = useAddress();
  const [gone, setGone] = useState(false);
  const preview = usePreview();
  if (gone) {
    return (
      <span className="inline-flex items-center gap-2 rounded-6 bg-bg-sunken px-3 py-2 text-text-subtle">
        <ImageOff size={16} aria-hidden />
        {alt || 'Picture'} isn’t available
      </span>
    );
  }
  const picture = (
    <img
      src={fileAddress(workspace, id)}
      alt={alt || 'Picture'}
      loading="lazy"
      draggable={false}
      onError={() => setGone(true)}
      className="max-h-120 max-w-full rounded-6 border border-line"
    />
  );
  if (still) return picture;
  return (
    <button
      type="button"
      aria-label={`Open ${alt || 'picture'}`}
      onClick={() => preview({ id, name: alt || 'Picture' })}
      className="inline-block max-w-full cursor-zoom-in rounded-6 align-top"
    >
      {picture}
    </button>
  );
}
