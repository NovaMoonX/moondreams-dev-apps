import type { ReactNode } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useActionModal } from '@moondreamsdev/dreamer-ui/hooks';
import { Download, Trash2 } from 'lucide-react';

import ActionChips from '@/components/ActionChips';
import DebugDetails from '@/components/DebugDetails';
import ExternalLinkText from '@/components/ExternalLinkText';
import SettingsRow from '@/components/SettingsRow';
import type { OnDeviceText } from '@/hooks/useOnDeviceText';
import { TEXT_MODEL_BLOCK_REASONS } from '@/lib/onDeviceText/capability';
import { toMegabytes, type TextModelVersion } from '@/lib/onDeviceText/config';
import type { TextModelProblem } from '@/lib/onDeviceText/modelStore';

const PROBLEM_TEXT: Record<TextModelProblem, string> = {
  download: 'The download didn’t finish. Check your connection and try again.',
  space: 'There isn’t room on this device to keep it.',
  check: 'What arrived wasn’t the expected file. Please try again later.',
};

interface OnDeviceModelRowProps {
  model: OnDeviceText;
  /** The feature's name, such as what the person can now ask. */
  title: string;
  icon: ReactNode;
  /** A line on what having it on this device adds. */
  description: ReactNode;
}

/** The `SettingsGroup` row that downloads the on-device text model, saying its size first, with its progress and a way to delete it. */
function OnDeviceModelRow({
  model,
  title,
  icon,
  description,
}: OnDeviceModelRowProps) {
  const { confirm } = useActionModal();
  const { fit, version, isDownloading, isStored, problem, keptBytes } = model;
  if (fit === null) return null;

  const percent =
    model.totalBytes > 0
      ? Math.round((model.loadedBytes / model.totalBytes) * 100)
      : 0;
  const retry = version ?? fit.best;

  const askToRemove = async () => {
    const isConfirmed = await confirm({
      title: 'Remove the download?',
      message: 'It is deleted from this device. You can download it again.',
      confirmText: 'Remove',
      destructive: true,
    });
    if (isConfirmed) model.remove();
  };

  const removeChip = (bytes: number) => (
    <ActionChips
      actions={[
        {
          key: 'remove',
          icon: <Trash2 className='size-4' aria-hidden='true' />,
          label: `Remove ${toMegabytes(bytes)} MB`,
          isQuiet: true,
          onClick: askToRemove,
        },
      ]}
    />
  );

  const downloadButton = (option: TextModelVersion, label: string) => (
    <Button
      key={option.id}
      type='button'
      variant='secondary'
      className='min-h-10'
      onClick={() => model.download(option.id)}
    >
      <Download className='mr-2 size-4' aria-hidden='true' />
      {label}
    </Button>
  );

  const note = (text: string) => (
    <p className='text-muted-foreground text-sm text-pretty'>{text}</p>
  );

  const licenceLink = (option: TextModelVersion) => (
    <p className='text-muted-foreground text-xs'>
      {option.name}, under the{' '}
      <ExternalLinkText
        href={option.licenceUrl}
        label={option.licence}
        className='align-bottom text-xs'
      />
    </p>
  );

  const failure = problem !== null && (
    <>
      <p role='alert' className='text-destructive text-sm text-pretty'>
        {PROBLEM_TEXT[problem]}
      </p>
      <DebugDetails message={model.problemDetail ?? problem} />
    </>
  );

  const renderPanel = () => {
    if (isDownloading) {
      return (
        <>
          {note(
            `Downloading… ${percent}% of ${toMegabytes(model.totalBytes)} MB`,
          )}
          <div
            role='progressbar'
            aria-label='Model download'
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            className='bg-muted h-1.5 overflow-hidden rounded-full'
          >
            <div
              className='bg-primary h-full rounded-full'
              style={{ width: `${percent}%` }}
            />
          </div>
          <Button
            type='button'
            variant='secondary'
            className='min-h-10'
            onClick={model.cancel}
          >
            Cancel
          </Button>
        </>
      );
    }
    if (isStored && version !== null) {
      const ruledOut = fit.blocks[version.id];
      return (
        <>
          {failure}
          {note(
            ruledOut === undefined
              ? 'On this device. It works with no internet.'
              : TEXT_MODEL_BLOCK_REASONS[ruledOut],
          )}
          {ruledOut !== undefined &&
            fit.best !== null &&
            downloadButton(
              fit.best,
              `Get the ${toMegabytes(fit.best.sizeBytes)} MB one instead`,
            )}
          {removeChip(version.sizeBytes)}
          {licenceLink(version)}
        </>
      );
    }
    if (problem !== null && retry !== null) {
      return (
        <>
          {failure}
          {downloadButton(retry, 'Try again')}
          {keptBytes > 0 && removeChip(keptBytes)}
        </>
      );
    }
    if (fit.best === null) {
      return (
        <>
          {fit.reason !== null && note(fit.reason)}
          {keptBytes > 0 && removeChip(keptBytes)}
        </>
      );
    }
    return (
      <>
        {note(
          `A one-time download of ${toMegabytes(fit.best.sizeBytes)} MB, best on Wi-Fi. It runs on this device and sends nothing.`,
        )}
        {fit.isSavingData && note('Data saver is on for this device.')}
        <div className='flex flex-col gap-2'>
          {downloadButton(fit.best, 'Download')}
          {fit.others.map((option) =>
            downloadButton(
              option,
              `Smaller one, ${toMegabytes(option.sizeBytes)} MB`,
            ),
          )}
        </div>
        {keptBytes > 0 && removeChip(keptBytes)}
        {licenceLink(fit.best)}
      </>
    );
  };

  return (
    <SettingsRow icon={icon} title={title} description={description}>
      {renderPanel()}
    </SettingsRow>
  );
}

export default OnDeviceModelRow;
