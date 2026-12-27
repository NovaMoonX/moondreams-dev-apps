import { Sunrise } from 'lucide-react';

import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import AppToggle from '@/components/AppToggle';
import SettingsRowWithSwitch from '@/components/SettingsRow';
import { useAuth } from '@/hooks/useAuth';
import { useAppSelector } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import { RECAP_WORDS } from '@apps/runway/constants';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import { setRecapOn } from '@apps/runway/store/actions/planActions';

function RecapSettingsRow() {
  const uid = useAuth().user?.uid ?? null;
  const { addToast } = useToast();
  const isOn = useAppSelector(
    (state) => state.runway.plan?.recapOffAt === null,
  );

  const choose = async (next: boolean) => {
    if (uid === null) return;
    try {
      await setRecapOn(uid, await getRunwayEncryption(uid), next);
    } catch (error) {
      addToast({
        title: getErrorMessage(error, 'The setting did not save.'),
        type: 'error',
      });
    }
  };

  return (
    <SettingsRowWithSwitch
      icon={<Sunrise className='size-5' />}
      title={RECAP_WORDS.name}
      description={RECAP_WORDS.settingsLine}
      control={
        <AppToggle
          aria-label={RECAP_WORDS.name}
          checked={isOn}
          onCheckedChange={(next) => void choose(next)}
        />
      }
    />
  );
}

export default RecapSettingsRow;
