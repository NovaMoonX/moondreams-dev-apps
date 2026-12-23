import type { ComponentProps } from 'react';

import { EDIT_PAGE_WORDS } from '@apps/runway/constants';
import GoalForm from '@apps/runway/forms/GoalForm';
import { EditPage } from '@apps/runway/forms/edit/EditPageParts';
import { useEditView } from '@apps/runway/forms/edit/useEditView';
import DeleteItemScreen from '@apps/runway/screens/plan/DeleteItemScreen';

const ORDER = [
  'name',
  'target',
  'byWhen',
  'amount',
  'often',
  'cadence',
  'pay',
  'priority',
  'extras',
  'group',
];
const LABELS = {
  priority: EDIT_PAGE_WORDS.priority,
  group: EDIT_PAGE_WORDS.whatFor,
};
const KEPT_IN_AFTER = 'priority';

interface GoalEditScreenProps {
  editing: NonNullable<ComponentProps<typeof GoalForm>['editing']>;
  onClose: () => void;
  onCancel: () => void;
  presets: Pick<
    ComponentProps<typeof GoalForm>,
    'presetDayKey' | 'presetEventId'
  >;
  deleting: Omit<
    ComponentProps<typeof DeleteItemScreen>,
    'onCancel' | 'onDeleted' | 'itemId' | 'kind' | 'name'
  > | null;
}

function GoalEditScreen({
  editing,
  onClose,
  onCancel,
  presets,
  deleting,
}: GoalEditScreenProps) {
  const { view, setView, subpage } = useEditView(editing.payload.name);
  return (
    <GoalForm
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
            kind='goal'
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

export default GoalEditScreen;
