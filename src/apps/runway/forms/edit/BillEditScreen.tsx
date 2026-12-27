import type { ComponentProps } from 'react';

import { EDIT_PAGE_WORDS } from '@apps/runway/constants';
import BillForm from '@apps/runway/forms/BillForm';
import { EditPage } from '@apps/runway/forms/edit/EditPageParts';
import { useEditView } from '@apps/runway/forms/edit/useEditView';
import DeleteItemScreen from '@apps/runway/screens/plan/DeleteItemScreen';

const ORDER = [
  'name',
  'amount',
  'due',
  'priority',
  'repeats',
  'paidWith',
  'keptIn',
  'group',
  'payOn',
  'ends',
  'funding',
  'setAside',
];
const LABELS = {
  priority: EDIT_PAGE_WORDS.priority,
  group: EDIT_PAGE_WORDS.whatFor,
  repeats: EDIT_PAGE_WORDS.howOften,
};

interface BillEditScreenProps {
  editing: NonNullable<ComponentProps<typeof BillForm>['editing']>;
  onClose: () => void;
  onCancel: () => void;
  presets: Pick<
    ComponentProps<typeof BillForm>,
    'presetDayKey' | 'presetEventId'
  >;
  /** What the delete page needs; null for an item that is removed only where it comes from. */
  deleting: Omit<
    ComponentProps<typeof DeleteItemScreen>,
    'onCancel' | 'onDeleted' | 'itemId' | 'kind' | 'name'
  > | null;
}

function BillEditScreen({
  editing,
  onClose,
  onCancel,
  presets,
  deleting,
}: BillEditScreenProps) {
  const { view, setView, subpage } = useEditView(editing.payload.name);
  return (
    <BillForm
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
            kind='bill'
            name={editing.payload.name}
            onCancel={() => setView('fields')}
            onDeleted={onClose}
          />
        ) : (
          <EditPage
            {...parts}
            order={ORDER}
            labels={LABELS}
            isPicking={view === 'emoji'}
            onPicking={(isPicking) => setView(isPicking ? 'emoji' : 'fields')}
            onDelete={deleting && (() => setView('delete'))}
          />
        )
      }
    />
  );
}

export default BillEditScreen;
