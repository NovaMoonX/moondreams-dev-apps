import AppToggle from '@/components/AppToggle';
import SettingsGroup from '@/components/SettingsGroup';
import SettingsRow from '@/components/SettingsRow';
import { usePinchSettings } from '@apps/pinch/hooks/usePinchSettings';

interface StepIngredientsRowProps {
  uid: string;
}

/** Whether cooking mode draws what each step uses under its words. Off, the same lines stay behind Ingredients. */
function StepIngredientsRow({ uid }: StepIngredientsRowProps) {
  const { settings, save } = usePinchSettings(uid);

  return (
    <SettingsGroup title='Cooking'>
      <SettingsRow
        icon='🥄'
        title='Ingredients under each step'
        description='What each step uses, with a tick for what’s gone in'
        control={
          <AppToggle
            aria-label='Ingredients under each step'
            checked={settings.stepIngredients}
            onCheckedChange={(isChecked) =>
              void save({ stepIngredients: isChecked })
            }
          />
        }
      />
    </SettingsGroup>
  );
}

export default StepIngredientsRow;
