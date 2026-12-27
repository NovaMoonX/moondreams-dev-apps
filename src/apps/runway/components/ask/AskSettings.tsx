import { useOnDeviceText } from '@/hooks/useOnDeviceText';
import OnDeviceModelRow from '@/components/OnDeviceModelRow';
import { ActionSection } from '@apps/runway/components/ActionSection';
import AskFace from '@apps/runway/components/ask/AskFace';
import { ASK_WORDS } from '@apps/runway/constants';

function AskSettings() {
  const model = useOnDeviceText();
  const isOffered =
    model.fit !== null && (model.isStored || model.fit.block !== 'unoffered');
  if (!isOffered) return null;

  return (
    <ActionSection caption={ASK_WORDS.settingsCaption}>
      <ul className='border-border rounded-2xl border px-3'>
        <OnDeviceModelRow
          model={model}
          title={ASK_WORDS.name}
          icon={<AskFace size='md' />}
          description={ASK_WORDS.rowDescription}
        />
      </ul>
    </ActionSection>
  );
}

export default AskSettings;
