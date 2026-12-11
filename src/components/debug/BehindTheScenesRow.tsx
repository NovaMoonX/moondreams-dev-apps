import { Wrench } from 'lucide-react';

import ActionRow from '@/components/ActionRow';
import { useCanSeeDebugDetails } from '@lib/debugProfiles/useCanSeeDebugDetails';

interface BehindTheScenesRowProps {
  onClick: () => void;
  label?: string;
  subtitle?: string;
}

/** A quiet row that opens a debug view; draws nothing unless the viewer is a debug viewer, so it can be placed unconditionally. */
function BehindTheScenesRow({
  onClick,
  label = 'Behind the scenes',
  subtitle,
}: BehindTheScenesRowProps) {
  const canSee = useCanSeeDebugDetails();
  if (!canSee) return null;

  return (
    <ActionRow
      icon={<Wrench />}
      label={label}
      subtitle={subtitle}
      onClick={onClick}
      hasChevron
    />
  );
}

export default BehindTheScenesRow;
