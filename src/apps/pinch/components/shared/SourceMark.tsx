import { join } from '@moondreamsdev/dreamer-ui/utils';

import AssistantLogo from '@/components/AssistantLogo';
import FallbackImage from '@/components/FallbackImage';
import { useAppSelector } from '@/store';
import { getAssistantKey } from '@/utils/assistantNameUtils';
import { brandLogoUrl } from '@/utils/brandLogoUtils';
import { useStorageImageUrl } from '@apps/pinch/hooks/useStorageImageUrl';
import { selectSourceSites } from '@apps/pinch/store/selectors';
import type { Source } from '@apps/pinch/types';

interface SourceMarkProps {
  source: Pick<
    Source,
    | 'id'
    | 'label'
    | 'imagePath'
    | 'channelImageUrl'
    | 'channelCheckedAt'
    | 'updatedAt'
  >;
  size?: number;
  className?: string;
}

/** A round picture for a source: the person's own, else the assistant's mark, the picture of the video channel it is named after, its website's logo, or the first letter of its name. */
function SourceMark({ source, size = 40, className }: SourceMarkProps) {
  const site = useAppSelector(selectSourceSites).get(source.id) ?? null;
  const ownUrl = useStorageImageUrl(source.imagePath, source.updatedAt);
  const isAssistant = getAssistantKey(source.label) !== null;
  const isWaitingForChannel =
    site?.videoId != null &&
    (source.channelCheckedAt === null ||
      source.channelCheckedAt < source.updatedAt);

  const channelUrl = site?.videoId != null ? source.channelImageUrl : null;

  const getUrl = () => {
    if (source.imagePath !== null) return ownUrl;
    if (isAssistant || isWaitingForChannel) return null;
    if (channelUrl) return channelUrl;
    return site?.host ? brandLogoUrl(site.host) : null;
  };
  const url = getUrl();

  const letter = (
    <span
      aria-hidden='true'
      className='bg-secondary text-secondary-foreground flex h-full w-full items-center justify-center font-semibold'
      style={{ fontSize: Math.max(10, size * 0.42) }}
    >
      {source.label.trim().charAt(0).toUpperCase() || '?'}
    </span>
  );

  const getContent = () => {
    if (source.imagePath === null && isAssistant) {
      return (
        <span className='flex h-full w-full items-center justify-center'>
          <AssistantLogo name={source.label} className='size-3/5' />
        </span>
      );
    }
    if (!url) return letter;
    return (
      <FallbackImage
        src={url}
        alt=''
        className={join(
          'h-full w-full',
          source.imagePath !== null || channelUrl
            ? 'object-cover'
            : 'object-contain',
        )}
        fallback={letter}
      />
    );
  };

  return (
    <span
      className={join(
        'border-border inline-flex shrink-0 overflow-hidden rounded-full border bg-white',
        className,
      )}
      style={{ width: size, height: size }}
    >
      {getContent()}
    </span>
  );
}

export default SourceMark;
