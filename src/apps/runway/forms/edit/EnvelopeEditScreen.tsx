import type { ComponentProps } from 'react';

import { EDIT_PAGE_WORDS } from '@apps/runway/constants';
import EnvelopeForm from '@apps/runway/forms/EnvelopeForm';
import { EditPage } from '@apps/runway/forms/edit/EditPageParts';
import { useEditView } from '@apps/runway/forms/edit/useEditView';
import DeleteItemScreen from '@apps/runway/screens/plan/DeleteItemScreen';

const ORDER = [
  'name',
  'amount',
  'often',
  'cadence',
  'pay',
  'priority',
  'extras',
  'max',
  'refill',
  'group',
];
const LABELS = {
  amount: EDIT_PAGE_WORDS.eachPay,
  priority: EDIT_PAGE_WORDS.priority,
  group: EDIT_PAGE_WORDS.whatFor,
};
const KEPT_IN_AFTER = 'max';

interface EnvelopeEditScreenProps {
  editing: NonNullable<ComponentProps<typeof EnvelopeForm>['editing']>;
  onClose: () => void;
  onCancel: () => void;
  presets: Pick<
    ComponentProps<typeof EnvelopeForm>,
    'presetDayKey' | 'presetEventId' | 'startFunding'
  >;
  deleting: Omit<
    ComponentProps<typeof DeleteItemScreen>,
    'onCancel' | 'onDeleted' | 'itemId' | 'kind' | 'name'
  > | null;
}

function EnvelopeEditScreen({
  editing,
  onClose,
  onCancel,
  presets,
  deleting,
}: EnvelopeEditScreenProps) {
  const { view, setView, subpage } = useEditView(editing.payload.name);
  return (
    <EnvelopeForm
      isOpen
      {...presets}
      title={editing.payload.name}
      editing={editing}
      onClose={onClose}
      onCancel={onCancel}
      subpage={subpage}
      page={(parts) =>
        view === 'delete' && deleting ? (
          <DeleteItemScreen
            {...deleting}
            itemId={editing.itemId}
            kind='envelope'
            name={editing.payload.name}
            onCancel={() => setView('fields')}
            onDeleted={onClose}
          />
        ) : (
          <EditPage
            {...parts}
            itemId={editing.itemId}
            order={ORDER}
            labels={LABELS}
            keptInAfter={KEPT_IN_AFTER}
            isPicking={view === 'emoji'}
            onPicking={(isPicking) => setView(isPicking ? 'emoji' : 'fields')}
            onDelete={deleting && (() => setView('delete'))}
          />
        )
      }
    />
  );
}

export default EnvelopeEditScreen;
