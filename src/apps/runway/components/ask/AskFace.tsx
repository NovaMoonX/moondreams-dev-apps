import { join } from '@moondreamsdev/dreamer-ui/utils';

const SIZES = {
  sm: { face: 'size-6', eye: 'h-1.5 w-1', gap: 'gap-1' },
  md: { face: 'size-8', eye: 'h-2 w-1.5', gap: 'gap-1.5' },
  lg: { face: 'size-20', eye: 'h-5 w-3', gap: 'gap-3.5' },
} as const;

interface AskFaceProps {
  size: keyof typeof SIZES;
  isBlinking?: boolean;
}

function AskFace({ size, isBlinking = false }: AskFaceProps) {
  const { face, eye, gap } = SIZES[size];
  return (
    <span
      className={join(
        'inline-flex shrink-0 items-center justify-center rounded-full bg-linear-135 from-(--runway-ask-ink) to-(--runway-ask-lift)',
        face,
        gap,
      )}
      aria-hidden='true'
    >
      {[0, 1].map((side) => (
        <span
          key={side}
          className={join(
            'rounded-full bg-white',
            eye,
            isBlinking && 'runway-blink',
          )}
        />
      ))}
    </span>
  );
}

export default AskFace;
