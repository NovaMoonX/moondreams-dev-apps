import AppToggle from '@/components/AppToggle';

interface HideDetailsToggleProps {
  isHiding: boolean;
  onHidingChange: (isHiding: boolean) => void;
}

/** The one "Hide amounts and names" switch of a debug sheet, shared by its raw data and its copied report. */
function HideDetailsToggle({
  isHiding,
  onHidingChange,
}: HideDetailsToggleProps) {
  return (
    <label className='flex min-h-10 items-center gap-2 text-sm'>
      <AppToggle checked={isHiding} onCheckedChange={onHidingChange} />
      Hide amounts and names
    </label>
  );
}

export default HideDetailsToggle;
