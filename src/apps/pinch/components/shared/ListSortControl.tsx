import { FilterSection } from '@/components/FilterBar';
import { PillGroup } from '@/components/PillGroup';
import SortControl, { type SortOrder } from '@/components/SortControl';
import {
  LIST_SORT_OPTIONS,
  LIST_SORT_ORDER_LABELS,
} from '@apps/pinch/constants';
import type { ListSortKey } from '@apps/pinch/types';
import { DEFAULT_LIST_SORT, type ListSort } from '@apps/pinch/utils/listSort';

const getOrderOptions = (key: ListSortKey) => {
  if (key === 'default') return null;

  const [first, second] = LIST_SORT_ORDER_LABELS[key];
  return [
    { value: 'natural', label: first },
    { value: 'reversed', label: second },
  ] as const;
};

const getSortOptions = (defaultLabel: string | undefined) =>
  LIST_SORT_OPTIONS.map((option) =>
    option.value === 'default' && defaultLabel
      ? { ...option, label: defaultLabel }
      : option,
  );

const pickSort = (sort: ListSort, key: ListSortKey): ListSort =>
  key === sort.key ? sort : { key, order: DEFAULT_LIST_SORT.order };

interface ListSortControlProps {
  /** Names the button and says what it sorts ("Sort recipes"). */
  label: string;
  sort: ListSort;
  onChange: (sort: ListSort) => void;
  /** What the view's own order is called ("By section"), when it is more than "Default". */
  defaultLabel?: string;
}

/** The sort icon beside a Recipes view's search: Default, Date created, Last edited and Name, each in two directions. */
function ListSortControl({
  label,
  sort,
  onChange,
  defaultLabel,
}: ListSortControlProps) {
  return (
    <SortControl
      label={label}
      options={getSortOptions(defaultLabel)}
      value={sort.key}
      defaultValue={DEFAULT_LIST_SORT.key}
      onChange={(key) => onChange(pickSort(sort, key))}
      getOrderOptions={getOrderOptions}
      order={sort.order}
      onOrderChange={(order) => onChange({ ...sort, order })}
    />
  );
}

/** The same choices as pills, for the top of a list's options sheet. */
export function ListSortSection({
  label,
  sort,
  onChange,
  defaultLabel,
}: ListSortControlProps) {
  const orderOptions = getOrderOptions(sort.key);

  return (
    <FilterSection title='Sort by'>
      <PillGroup
        label={label}
        options={getSortOptions(defaultLabel)}
        value={sort.key}
        onChange={(key) => onChange(pickSort(sort, key))}
      />
      {orderOptions && (
        <PillGroup<SortOrder>
          label='Order'
          options={orderOptions}
          value={sort.order}
          onChange={(order) => onChange({ ...sort, order })}
          isThin
        />
      )}
    </FilterSection>
  );
}

export default ListSortControl;
