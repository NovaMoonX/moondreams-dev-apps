import AppToggle from '@/components/AppToggle';
import SettingsGroup from '@/components/SettingsGroup';
import SettingsRow from '@/components/SettingsRow';
import { usePinchSettings } from '@apps/pinch/hooks/usePinchSettings';

interface PhotosSectionProps {
  uid: string;
}

/** Whether a recipe's Photo drawer looks for pictures on the web while it has no photo. Off, the title is never sent anywhere. */
function PhotosSection({ uid }: PhotosSectionProps) {
  const { settings, save } = usePinchSettings(uid);

  return (
    <SettingsGroup title='Photos'>
      <SettingsRow
        icon='🖼️'
        title='Suggest photos for recipes'
        description='When a recipe has no photo, Pinch searches the web with its title and shows pictures to pick from. Nothing else is sent.'
        control={
          <AppToggle
            aria-label='Suggest photos for recipes'
            checked={settings.suggestPhotos}
            onCheckedChange={(isChecked) =>
              void save({ suggestPhotos: isChecked })
            }
          />
        }
      />
    </SettingsGroup>
  );
}

export default PhotosSection;
