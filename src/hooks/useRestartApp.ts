import { useActionModal } from '@moondreamsdev/dreamer-ui/hooks';

import { reloadPage } from '@lib/app/appUpdate';
import { hasUnsavedWork } from '@lib/app/unsavedWork';

/** Reloads the page, into the newest version when one is out (or runs `reload` in its place), first asking whether to throw away a form's typed work when one holds some; `onProceed` runs only once it is going ahead. */
export function useRestartApp(
  onProceed?: () => void,
  reload: () => unknown = reloadPage,
  verb: 'Restart' | 'Update' = 'Restart',
) {
  const { confirm } = useActionModal();

  const restart = async () => {
    if (hasUnsavedWork()) {
      const isConfirmed = await confirm({
        title: `${verb} and lose what you typed?`,
        message:
          verb === 'Update'
            ? 'Finish and save it first, then update. Updating now throws it away.'
            : 'Finish and save it first, then restart. Restarting now throws it away.',
        confirmText: `${verb} anyway`,
        cancelText: 'Keep editing',
        destructive: true,
      });
      if (!isConfirmed) return;
    }
    onProceed?.();
    await reload();
  };

  const result = () => {
    void restart();
  };
  return result;
}
