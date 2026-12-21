import { useState, type ReactNode } from 'react';

import {
  Badge,
  Button,
  Disclosure,
  DropdownMenuFactories,
  Input,
  Modal,
  Tooltip,
} from '@moondreamsdev/dreamer-ui/components';
import DropdownMenu from '@/components/DropdownMenu';
import AppSelect from '@/components/AppSelect';
import { useActionModal } from '@moondreamsdev/dreamer-ui/hooks';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import AppToggle from '@/components/AppToggle';
import {
  Activity,
  Calendar,
  Cat as CatIcon,
  Check,
  ChevronDown,
  Hospital,
  Mic,
  Pencil,
  Pill,
  Plus,
  Receipt,
  Scale,
  Stethoscope,
  Syringe,
  Trash2,
  X,
  type LucideIcon,
} from 'lucide-react';
import { shallowEqual } from 'react-redux';

import { useBackStep, useSheetHistory } from '@/hooks/useBackHistory';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { useAppDispatch, useAppSelector } from '@/store';
import {
  fromLocalDateAndTimeInputValues,
  toLocalDateInputValue,
  toLocalTimeInputValue,
} from '@/utils/dateInputUtils';
import { formatDate, formatDateTime } from '@/utils/formatUtils';

import {
  confirmIngestionDraft,
  discardIngestionDraft,
  updateIngestionDraft,
  type IngestionDraftSelections,
} from '../store/actions/ingestionDraftsActions';
import {
  selectCatsByHousehold,
  selectClinicsByHousehold,
  selectVisitsByHousehold,
} from '../store/selectors';
import {
  DEFAULT_EXPENSE_CATEGORIES,
  getExpenseCategoryLabel,
} from '../utils/budgetCalculators';
import type {
  Cat,
  CatSex,
  HealthRecordType,
  IngestionDraft,
  VisitReason,
} from '../types';
import RecordTypeField, {
  NEW_TYPE_VALUE,
  type RecordTypeChoice,
} from './RecordTypeField';
import DateInput from '@/components/DateInput';

const mutedLinkClassName = 'text-muted-foreground hover:text-foreground px-0';

/** Same thresholds/tokens as other confidence-style indicators in this app (see StatsSummary). */
function getConfidenceClassName(confidence: number): string {
  if (confidence >= 0.8) {
    return 'text-success';
  }

  if (confidence >= 0.5) {
    return 'text-warning';
  }

  return 'text-destructive';
}

/** Changing just the date half of a timestamp, keeping its existing time-of-day. */
function withUpdatedDate(
  current: number,
  dateValue: string,
): number | undefined {
  return fromLocalDateAndTimeInputValues(
    dateValue,
    toLocalTimeInputValue(current),
  );
}

/** Changing just the time half of a timestamp, keeping its existing date. */
function withUpdatedTime(
  current: number,
  timeValue: string,
): number | undefined {
  return fromLocalDateAndTimeInputValues(
    toLocalDateInputValue(current),
    timeValue,
  );
}

const SEX_OPTIONS = [
  { text: 'Unknown', value: 'unknown' },
  { text: 'Male', value: 'male' },
  { text: 'Female', value: 'female' },
];

const REASON_OPTIONS = [
  { text: 'Checkup', value: 'checkup' },
  { text: 'Illness', value: 'illness' },
  { text: 'Accident', value: 'accident' },
  { text: 'Vaccination', value: 'vaccination' },
  { text: 'Follow-up', value: 'follow_up' },
  { text: 'Custom', value: 'custom' },
];

function getOptionLabel(
  options: Array<{ text: string; value: string }>,
  value: string | null | undefined,
) {
  return options.find((option) => option.value === value)?.text ?? value ?? '';
}

interface IngestionDraftReviewModalProps {
  isOpen: boolean;
  householdId: string;
  uid: string;
  draft: IngestionDraft;
  file: File | null;
  intent?: 'expense' | 'record';
  onClose: () => void;
  /** Voice drafts only: discards this draft and starts listening again without leaving the review flow. */
  onReRecord?: () => void;
  /** Back and Escape take this instead of closing, for a review reached from an earlier step. */
  onBack?: () => void;
  /** Closing throws the draft away (a voice entry), so every way out asks first. */
  isDiscardedOnClose?: boolean;
}

type ReviewSection =
  | 'cat'
  | 'clinic'
  | 'visit'
  | 'vaccinations'
  | 'preventives'
  | 'weight'
  | 'symptoms'
  | 'conditions'
  | 'expense';

type ExpandedSection = ReviewSection | 'all' | null;

const SECTION_LABELS: Record<ReviewSection, string> = {
  cat: 'Cats',
  clinic: 'Clinics',
  visit: 'Visits',
  vaccinations: 'Vaccinations',
  preventives: 'Preventives',
  weight: 'Weight',
  symptoms: 'Symptoms',
  conditions: 'Conditions',
  expense: 'Expenses',
};

const SECTION_SINGULAR_LABELS: Record<ReviewSection, string> = {
  cat: 'Cat',
  clinic: 'Vet clinic',
  visit: 'Visit',
  vaccinations: 'Vaccination',
  preventives: 'Preventive',
  weight: 'Weight entry',
  symptoms: 'Symptom',
  conditions: 'Condition',
  expense: 'Expense',
};

const SECTION_ICONS: Record<ReviewSection, LucideIcon> = {
  cat: CatIcon,
  clinic: Hospital,
  visit: Calendar,
  vaccinations: Syringe,
  preventives: Pill,
  weight: Scale,
  symptoms: Activity,
  conditions: Stethoscope,
  expense: Receipt,
};

type ArrayIncludeKey =
  | 'includeCats'
  | 'includeClinics'
  | 'includeVisits'
  | 'includeVaccinations'
  | 'includePreventives'
  | 'includeWeightEntries'
  | 'includeSymptoms'
  | 'includeConditions'
  | 'includeExpenses';

interface EditingKey {
  section:
    | 'cat'
    | 'clinic'
    | 'visit'
    | 'vaccination'
    | 'preventive'
    | 'weight'
    | 'symptom'
    | 'condition'
    | 'expense';
  index: number;
}

function blankCat(): IngestionDraft['proposedCats'][number] {
  return {
    name: '',
    breed: null,
    dateOfBirth: null,
    isDateOfBirthEstimated: null,
    sex: null,
  };
}
function blankClinic(): IngestionDraft['proposedClinics'][number] {
  return { name: '', phone: null, email: null, website: null, address: null };
}
function blankVisit(): IngestionDraft['proposedVisits'][number] {
  return {
    catNames: [],
    clinicName: null,
    scheduledAt: Date.now(),
    reason: 'checkup',
    customReasonLabel: null,
    notes: null,
  };
}
function blankVaccination(): IngestionDraft['proposedVaccinations'][number] {
  return {
    catName: null,
    name: '',
    administeredAt: Date.now(),
    expiresAt: null,
    lotNumber: null,
  };
}
function blankPreventive(): IngestionDraft['proposedPreventives'][number] {
  return {
    catNames: [],
    name: '',
    type: 'other',
    administeredAt: Date.now(),
    expiresAt: null,
    dosage: null,
  };
}
function blankWeight(): IngestionDraft['proposedWeightEntries'][number] {
  return { catName: null, weight: 0, unit: 'lb', measuredAt: Date.now() };
}
function blankSymptom(): IngestionDraft['proposedSymptoms'][number] {
  return {
    catName: null,
    description: '',
    quickTags: [],
    firstNoticedAt: Date.now(),
    severity: null,
  };
}
function blankCondition(): IngestionDraft['proposedConditions'][number] {
  return {
    catName: null,
    name: '',
    category: 'illness',
    status: 'active',
    occurredAt: Date.now(),
    description: null,
  };
}
function blankExpense(): IngestionDraft['proposedExpenses'][number] {
  return {
    catNames: [],
    items: [{ category: 'other', label: null, amount: 0 }],
    incurredAt: Date.now(),
    notes: null,
  };
}

function IncludeToggle({
  included,
  onToggle,
  label = 'Include',
  disabled = false,
}: {
  included: boolean;
  onToggle: () => void;
  label?: string;
  disabled?: boolean;
}) {
  return (
    <label className='flex items-center gap-2 text-sm'>
      <AppToggle
        size='sm'
        checked={included}
        onCheckedChange={onToggle}
        disabled={disabled}
      />
      {label}
    </label>
  );
}

function EditPencilButton({
  editing,
  onClick,
  onDelete,
}: {
  editing: boolean;
  onClick: () => void;
  onDelete?: () => void;
}) {
  return (
    <div className='flex items-center gap-1'>
      <Button
        type='button'
        variant='secondary'
        size='icon'
        aria-label={editing ? 'Done editing' : 'Edit'}
        onClick={onClick}
        className='bg-transparent'
      >
        {editing ? (
          <Check className='h-4 w-4' />
        ) : (
          <Pencil className='h-4 w-4' />
        )}
      </Button>
      {onDelete && (
        <Button
          type='button'
          variant='secondary'
          size='icon'
          aria-label='Remove item'
          onClick={onDelete}
          className='text-destructive bg-transparent'
        >
          <Trash2 className='h-4 w-4' />
        </Button>
      )}
    </div>
  );
}

function ReviewStatusBadge({
  label,
  message,
  variant,
  badgePlacement,
  className,
}: {
  label: string;
  message: string;
  variant: 'success' | 'warning';
  /** Where the badge sits within the modal, so the tooltip can open toward the free space. */
  badgePlacement: 'left' | 'center' | 'right';
  className?: string;
}) {
  const tooltipPlacement =
    badgePlacement === 'left'
      ? 'right'
      : badgePlacement === 'right'
        ? 'left'
        : 'top';
  return (
    <Tooltip
      message={
        <div
          className={join('text-xs', badgePlacement === 'center' && 'max-w-48')}
        >
          {message}
        </div>
      }
      placement={tooltipPlacement}
    >
      <Badge
        variant={variant}
        size='xs'
        className={join('cursor-help', className)}
      >
        {label}
      </Badge>
    </Tooltip>
  );
}

/** Chip list of attached cat names with remove buttons, plus a reveal-link to append another existing cat. */
function CatNamesEditor({
  catNames,
  cats,
  onChange,
}: {
  catNames: string[];
  cats: Cat[];
  onChange: (next: string[]) => void;
}) {
  const [adding, setAdding] = useState(false);
  const availableToAdd = cats.filter(
    (cat) =>
      !catNames.some((name) => name.toLowerCase() === cat.name.toLowerCase()),
  );

  return (
    <div className='space-y-1'>
      {catNames.length > 0 && (
        <div className='flex flex-wrap gap-1'>
          {catNames.map((name, index) => (
            <span
              key={`${name}-${index}`}
              className='bg-muted inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs'
            >
              {name}
              <Button
                variant='base'
                size='icon'
                type='button'
                aria-label={`Remove ${name}`}
                onClick={() => onChange(catNames.filter((_, i) => i !== index))}
                className='h-4 w-4 p-0'
              >
                <X className='h-3 w-3' />
              </Button>
            </span>
          ))}
        </div>
      )}
      {adding ? (
        <AppSelect
          options={availableToAdd.map((cat) => ({
            text: cat.name,
            value: cat.name,
          }))}
          value=''
          placeholder='Select a cat to add'
          onChange={(value) => {
            if (value) {
              onChange([...catNames, value]);
            }
            setAdding(false);
          }}
        />
      ) : (
        availableToAdd.length > 0 && (
          <Button
            type='button'
            variant='link'
            size='sm'
            className={mutedLinkClassName}
            onClick={() => setAdding(true)}
          >
            + Add cat
          </Button>
        )
      )}
    </div>
  );
}

/** For proposals that attach to exactly one cat — keeps the current name selectable even if it's not (yet) a household cat. */
function SingleCatSelect({
  catName,
  cats,
  onChange,
}: {
  catName: string | null;
  cats: Cat[];
  onChange: (name: string | null) => void;
}) {
  const options = [
    ...cats.map((cat) => ({ text: cat.name, value: cat.name })),
    ...(catName &&
    !cats.some((cat) => cat.name.toLowerCase() === catName.toLowerCase())
      ? [{ text: catName, value: catName }]
      : []),
  ];

  return (
    <AppSelect
      options={options}
      value={catName ?? ''}
      placeholder='Select a cat'
      onChange={(value) => onChange(value || null)}
    />
  );
}

function ReviewProgressPills({
  sections,
  reviewed,
  expanded,
  onSelect,
}: {
  sections: ReviewSection[];
  reviewed: Set<ReviewSection>;
  expanded: ExpandedSection;
  onSelect: (section: ReviewSection | 'all') => void;
}) {
  return (
    <div className='flex flex-wrap gap-1.5'>
      <Button
        type='button'
        variant='base'
        size='sm'
        onClick={() => onSelect('all')}
        className={join(
          'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs !transition-none',
          expanded === 'all'
            ? 'border-primary text-primary'
            : 'border-border text-muted-foreground',
        )}
      >
        All
      </Button>
      {sections.map((section) => {
        const isActive = expanded === section;
        const isReviewed = reviewed.has(section);
        const Icon = SECTION_ICONS[section];
        return (
          <Button
            key={section}
            type='button'
            variant='base'
            size='sm'
            onClick={() => onSelect(section)}
            className={join(
              'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs !transition-none',
              isActive
                ? 'border-primary text-primary'
                : isReviewed
                  ? 'border-border bg-muted text-foreground'
                  : 'border-border text-muted-foreground',
            )}
          >
            <Icon className='h-3 w-3' /> {SECTION_LABELS[section]}
          </Button>
        );
      })}
    </div>
  );
}

function Section({
  title,
  section,
  expanded,
  onToggle,
  children,
}: {
  title: ReactNode;
  section: ReviewSection;
  expanded: ExpandedSection;
  onToggle: (section: ReviewSection) => void;
  children: ReactNode;
}) {
  const Icon = SECTION_ICONS[section];

  return (
    <div className='border-border rounded-lg border-2'>
      <Disclosure
        label={
          <span className='flex items-center gap-2 font-medium'>
            <Icon className='h-4 w-4' /> {title}
          </span>
        }
        isOpen={expanded === section || expanded === 'all'}
        onToggle={() => onToggle(section)}
        buttonClassName='w-full px-3 py-2.5 hover:bg-muted/40'
        className='overflow-visible'
      >
        <div className='border-border bg-muted/20 space-y-3 border-t-2 p-3'>
          {children}
        </div>
      </Disclosure>
    </div>
  );
}

function IngestionDraftReviewModal({
  isOpen,
  householdId,
  uid,
  draft,
  file,
  intent,
  onClose,
  onReRecord,
  onBack,
  isDiscardedOnClose = false,
}: IngestionDraftReviewModalProps) {
  const dispatch = useAppDispatch();
  const { confirm } = useActionModal();
  const cats = useAppSelector(selectCatsByHousehold(householdId), shallowEqual);
  const clinics = useAppSelector(
    selectClinicsByHousehold(householdId),
    shallowEqual,
  );
  const visits = useAppSelector(
    selectVisitsByHousehold(householdId),
    shallowEqual,
  );
  const matchedCatIds =
    draft.matchedCatIds ?? draft.proposedCats.map(() => null);
  const matchedClinicIds =
    draft.matchedClinicIds ?? draft.proposedClinics.map(() => null);
  const matchedVisitIds =
    draft.matchedVisitIds ?? draft.proposedVisits.map(() => null);
  const matchedVaccinationIds =
    draft.matchedVaccinationIds ?? draft.proposedVaccinations.map(() => null);
  const matchedPreventiveIds =
    draft.matchedPreventiveIds ?? draft.proposedPreventives.map(() => null);
  const likelyDuplicateWeightEntries =
    draft.likelyDuplicateWeightEntries ??
    draft.proposedWeightEntries.map(() => false);
  const likelyDuplicateSymptoms =
    draft.likelyDuplicateSymptoms ?? draft.proposedSymptoms.map(() => false);
  const likelyDuplicateVaccinations =
    draft.likelyDuplicateVaccinations ??
    draft.proposedVaccinations.map(() => false);
  const likelyDuplicatePreventives =
    draft.likelyDuplicatePreventives ??
    draft.proposedPreventives.map(() => false);
  const likelyDuplicateExpenses =
    draft.likelyDuplicateExpenses ?? draft.proposedExpenses.map(() => false);
  const matchedLibraryConditionIds =
    draft.matchedLibraryConditionIds ??
    draft.proposedConditions.map(() => null);
  const matchedCatConditionIds =
    draft.matchedCatConditionIds ?? draft.proposedConditions.map(() => null);

  const sectionsWithContent: ReviewSection[] = [
    ...(draft.proposedCats.length ? (['cat'] as const) : []),
    ...(draft.proposedClinics.length ? (['clinic'] as const) : []),
    ...(draft.proposedVisits.length ? (['visit'] as const) : []),
    ...(draft.proposedVaccinations.length ? (['vaccinations'] as const) : []),
    ...(draft.proposedPreventives.length ? (['preventives'] as const) : []),
    ...(draft.proposedWeightEntries.length ? (['weight'] as const) : []),
    ...(draft.proposedSymptoms.length ? (['symptoms'] as const) : []),
    ...(draft.proposedConditions.length ? (['conditions'] as const) : []),
    ...(draft.proposedExpenses.length ? (['expense'] as const) : []),
  ];
  const initialSection: ReviewSection | null =
    intent === 'expense' && draft.proposedExpenses.length
      ? 'expense'
      : (sectionsWithContent[0] ?? null);

  const [expanded, setExpanded] = useState<ExpandedSection>(initialSection);
  const [reviewed, setReviewed] = useState<Set<ReviewSection>>(
    new Set(initialSection ? [initialSection] : []),
  );
  const [editing, setEditing] = useState<EditingKey | null>(null);
  const [editingVisitNotes, setEditingVisitNotes] = useState<Set<number>>(
    new Set(),
  );
  const [pickingExisting, setPickingExisting] = useState<Set<string>>(
    new Set(),
  );
  const [addedItemKeys, setAddedItemKeys] = useState<Set<string>>(new Set());
  const [selections, setSelections] = useState<IngestionDraftSelections>({
    saveAsRecord: draft.suggestKeepAsRecord,
    catIds: matchedCatIds,
    clinicIds: matchedClinicIds,
    visitIds: matchedVisitIds,
    vaccinationIds: matchedVaccinationIds,
    preventiveIds: matchedPreventiveIds,
    includeVaccinations: likelyDuplicateVaccinations.map(
      (isDuplicate) => !isDuplicate,
    ),
    includePreventives: likelyDuplicatePreventives.map(
      (isDuplicate) => !isDuplicate,
    ),
    includeExpenses: likelyDuplicateExpenses.map((isDuplicate) => !isDuplicate),
    includeWeightEntries: likelyDuplicateWeightEntries.map(
      (isDuplicate) => !isDuplicate,
    ),
    includeSymptoms: likelyDuplicateSymptoms.map((isDuplicate) => !isDuplicate),
    conditionIds: matchedCatConditionIds,
    conditionLibraryIds: matchedLibraryConditionIds,
  });
  const [recordTypeChoice, setRecordTypeChoice] = useState<RecordTypeChoice>({
    value: draft.proposedRecordType ?? 'vet_paperwork',
    customRecordTypeId: null,
    customLabel: '',
  });
  const [recordLabel, setRecordLabel] = useState('');
  const [recordLabelOpen, setRecordLabelOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [openingChoices] = useState(() =>
    JSON.stringify({ selections, recordTypeChoice }),
  );
  const isChoicesChanged =
    JSON.stringify({ selections, recordTypeChoice }) !== openingChoices ||
    recordLabel.trim() !== '';
  const discardWords = isDiscardedOnClose
    ? { title: 'Discard this entry?', message: 'Nothing from it is saved.' }
    : {
        title: 'Discard your choices?',
        message: 'The document stays in Unfinished uploads.',
      };
  const requestClose = useDiscardGuard({
    isDirty: isOpen && (isDiscardedOnClose || isChoicesChanged),
    isBusy: isSubmitting,
    onClose,
    ...discardWords,
  });
  const requestBack = useDiscardGuard({
    isDirty: isOpen && isChoicesChanged,
    isBusy: isSubmitting,
    onClose: () => onBack?.(),
    ...discardWords,
  });
  const { dialogId, onDialogClose } = useSheetHistory(isOpen, requestClose);
  useBackStep(isOpen && onBack !== undefined, requestBack);

  const toggleSection = (section: ReviewSection) => {
    setExpanded((current) => (current === section ? null : section));
    setReviewed((current) => new Set(current).add(section));
  };
  const expandAllSections = () => {
    setExpanded('all');
    setReviewed(new Set(sectionsWithContent));
  };

  const isEditing = (section: EditingKey['section'], index: number) =>
    editing?.section === section && editing.index === index;
  const toggleEditing = (section: EditingKey['section'], index: number) => {
    setEditing((current) =>
      current && current.section === section && current.index === index
        ? null
        : { section, index },
    );
  };
  const toggleTargetEditing = (section: 'cat' | 'clinic', index: number) => {
    const enteringEditing = !isEditing(section, index);
    toggleEditing(section, index);
    if (!enteringEditing) {
      return;
    }
    setSelections((current) => {
      const key = section === 'cat' ? 'catIds' : 'clinicIds';
      const values = [...(current[key] ?? [])];
      values[index] = null;
      return { ...current, [key]: values };
    });
  };

  const isEditingVisitNotes = (index: number) => editingVisitNotes.has(index);
  const startEditingVisitNotes = (index: number) =>
    setEditingVisitNotes((current) => new Set(current).add(index));

  const isPickingExisting = (section: 'cat' | 'clinic', index: number) =>
    pickingExisting.has(`${section}-${index}`);
  const startPickingExisting = (section: 'cat' | 'clinic', index: number) =>
    setPickingExisting((current) =>
      new Set(current).add(`${section}-${index}`),
    );
  const stopPickingExisting = (section: 'cat' | 'clinic', index: number) => {
    setPickingExisting((current) => {
      const next = new Set(current);
      next.delete(`${section}-${index}`);
      return next;
    });
    const key = section === 'cat' ? 'catIds' : 'clinicIds';
    setSelections((current) => {
      const values = [...(current[key] ?? [])];
      values[index] = null;
      return { ...current, [key]: values };
    });
  };

  const toggleArrayInclude = (key: ArrayIncludeKey, index: number) => {
    setSelections((current) => {
      const values = [...(current[key] ?? [])];
      values[index] = values[index] !== false ? false : true;
      return { ...current, [key]: values };
    });
  };
  const isIncluded = (key: ArrayIncludeKey, index: number) =>
    selections[key]?.[index] !== false;
  const getItemKey = (section: ReviewSection, index: number) =>
    `${section}-${index}`;
  const isAddedItem = (section: ReviewSection, index: number) =>
    addedItemKeys.has(getItemKey(section, index));

  const updateDraft = (
    changes: Parameters<typeof updateIngestionDraft>[0]['changes'],
  ) =>
    void dispatch(
      updateIngestionDraft({ householdId, draftId: draft.id, changes }),
    );

  const updateCatAt = (
    index: number,
    patch: Partial<IngestionDraft['proposedCats'][number]>,
  ) => {
    updateDraft({
      proposedCats: draft.proposedCats.map((item, i) =>
        i === index ? { ...item, ...patch } : item,
      ),
    });
  };
  const updateClinicAt = (
    index: number,
    patch: Partial<IngestionDraft['proposedClinics'][number]>,
  ) => {
    updateDraft({
      proposedClinics: draft.proposedClinics.map((item, i) =>
        i === index ? { ...item, ...patch } : item,
      ),
    });
  };
  const updateVisitAt = (
    index: number,
    patch: Partial<IngestionDraft['proposedVisits'][number]>,
  ) => {
    updateDraft({
      proposedVisits: draft.proposedVisits.map((item, i) =>
        i === index ? { ...item, ...patch } : item,
      ),
    });
    if (
      'scheduledAt' in patch ||
      'clinicName' in patch ||
      'catNames' in patch
    ) {
      setSelections((current) => {
        const values = [...(current.visitIds ?? [])];
        values[index] = null;
        return { ...current, visitIds: values };
      });
    }
  };
  const updateVaccinationAt = (
    index: number,
    patch: Partial<IngestionDraft['proposedVaccinations'][number]>,
  ) => {
    updateDraft({
      proposedVaccinations: draft.proposedVaccinations.map((item, i) =>
        i === index ? { ...item, ...patch } : item,
      ),
    });
    if ('name' in patch || 'catName' in patch) {
      setSelections((current) => {
        const values = [...(current.vaccinationIds ?? [])];
        values[index] = null;
        return { ...current, vaccinationIds: values };
      });
    }
  };
  const updatePreventiveAt = (
    index: number,
    patch: Partial<IngestionDraft['proposedPreventives'][number]>,
  ) => {
    updateDraft({
      proposedPreventives: draft.proposedPreventives.map((item, i) =>
        i === index ? { ...item, ...patch } : item,
      ),
    });
    if ('name' in patch || 'type' in patch || 'catNames' in patch) {
      setSelections((current) => {
        const values = [...(current.preventiveIds ?? [])];
        values[index] = null;
        return { ...current, preventiveIds: values };
      });
    }
  };
  const updateWeightAt = (
    index: number,
    patch: Partial<IngestionDraft['proposedWeightEntries'][number]>,
  ) =>
    updateDraft({
      proposedWeightEntries: draft.proposedWeightEntries.map((item, i) =>
        i === index ? { ...item, ...patch } : item,
      ),
    });
  const updateSymptomAt = (
    index: number,
    patch: Partial<IngestionDraft['proposedSymptoms'][number]>,
  ) =>
    updateDraft({
      proposedSymptoms: draft.proposedSymptoms.map((item, i) =>
        i === index ? { ...item, ...patch } : item,
      ),
    });
  const updateConditionAt = (
    index: number,
    patch: Partial<IngestionDraft['proposedConditions'][number]>,
  ) => {
    updateDraft({
      proposedConditions: draft.proposedConditions.map((item, i) =>
        i === index ? { ...item, ...patch } : item,
      ),
    });
    if ('name' in patch || 'catName' in patch) {
      setSelections((current) => {
        const values = [...(current.conditionIds ?? [])];
        const libraryValues = [...(current.conditionLibraryIds ?? [])];
        values[index] = null;
        libraryValues[index] = null;
        return {
          ...current,
          conditionIds: values,
          conditionLibraryIds: libraryValues,
        };
      });
    }
  };
  const updateExpenseAt = (
    index: number,
    patch: Partial<IngestionDraft['proposedExpenses'][number]>,
  ) =>
    updateDraft({
      proposedExpenses: draft.proposedExpenses.map((item, i) =>
        i === index ? { ...item, ...patch } : item,
      ),
    });
  const updateExpenseItemAt = (
    expenseIndex: number,
    itemIndex: number,
    patch: Partial<IngestionDraft['proposedExpenses'][number]['items'][number]>,
  ) => {
    const expense = draft.proposedExpenses[expenseIndex];
    updateExpenseAt(expenseIndex, {
      items: expense.items.map((item, i) =>
        i === itemIndex ? { ...item, ...patch } : item,
      ),
    });
  };

  const removeItem = (section: ReviewSection, index: number) => {
    const removeAt = <T,>(items: T[]) =>
      items.filter((_, itemIndex) => itemIndex !== index);

    switch (section) {
      case 'cat':
        updateDraft({ proposedCats: removeAt(draft.proposedCats) });
        break;
      case 'clinic':
        updateDraft({ proposedClinics: removeAt(draft.proposedClinics) });
        break;
      case 'visit':
        updateDraft({ proposedVisits: removeAt(draft.proposedVisits) });
        break;
      case 'vaccinations':
        updateDraft({
          proposedVaccinations: removeAt(draft.proposedVaccinations),
        });
        break;
      case 'preventives':
        updateDraft({
          proposedPreventives: removeAt(draft.proposedPreventives),
        });
        break;
      case 'weight':
        updateDraft({
          proposedWeightEntries: removeAt(draft.proposedWeightEntries),
        });
        break;
      case 'symptoms':
        updateDraft({ proposedSymptoms: removeAt(draft.proposedSymptoms) });
        break;
      case 'conditions':
        updateDraft({ proposedConditions: removeAt(draft.proposedConditions) });
        break;
      case 'expense':
        updateDraft({ proposedExpenses: removeAt(draft.proposedExpenses) });
        break;
    }

    setSelections((current) => {
      const next = { ...current };
      const removeSelection = (key: keyof IngestionDraftSelections) => {
        const values = next[key];
        if (Array.isArray(values)) {
          next[key] = values.filter(
            (_, itemIndex) => itemIndex !== index,
          ) as never;
        }
      };

      if (section === 'cat') removeSelection('catIds');
      if (section === 'clinic') removeSelection('clinicIds');
      if (section === 'visit') removeSelection('visitIds');
      if (section === 'vaccinations') removeSelection('vaccinationIds');
      if (section === 'preventives') removeSelection('preventiveIds');
      if (section === 'conditions') {
        removeSelection('conditionIds');
        removeSelection('conditionLibraryIds');
      }
      return next;
    });
    setAddedItemKeys((current) => {
      const next = new Set<string>();
      current.forEach((key) => {
        const [keySection, keyIndex] = key.split('-');
        const parsedIndex = Number(keyIndex);
        if (keySection !== section || parsedIndex < index) {
          next.add(key);
        } else if (parsedIndex > index) {
          next.add(getItemKey(section, parsedIndex - 1));
        }
      });
      return next;
    });
    setEditing(null);
  };

  const addBlankItem = (section: ReviewSection) => {
    const nextIndex =
      section === 'cat'
        ? draft.proposedCats.length
        : section === 'clinic'
          ? draft.proposedClinics.length
          : section === 'visit'
            ? draft.proposedVisits.length
            : section === 'vaccinations'
              ? draft.proposedVaccinations.length
              : section === 'preventives'
                ? draft.proposedPreventives.length
                : section === 'weight'
                  ? draft.proposedWeightEntries.length
                  : section === 'symptoms'
                    ? draft.proposedSymptoms.length
                    : section === 'conditions'
                      ? draft.proposedConditions.length
                      : draft.proposedExpenses.length;

    switch (section) {
      case 'cat':
        updateDraft({ proposedCats: [...draft.proposedCats, blankCat()] });
        setEditing({ section: 'cat', index: nextIndex });
        break;
      case 'clinic':
        updateDraft({
          proposedClinics: [...draft.proposedClinics, blankClinic()],
        });
        setEditing({ section: 'clinic', index: nextIndex });
        break;
      case 'visit':
        updateDraft({
          proposedVisits: [...draft.proposedVisits, blankVisit()],
        });
        setEditing({ section: 'visit', index: draft.proposedVisits.length });
        break;
      case 'vaccinations':
        updateDraft({
          proposedVaccinations: [
            ...draft.proposedVaccinations,
            blankVaccination(),
          ],
        });
        setEditing({
          section: 'vaccination',
          index: draft.proposedVaccinations.length,
        });
        break;
      case 'preventives':
        updateDraft({
          proposedPreventives: [
            ...draft.proposedPreventives,
            blankPreventive(),
          ],
        });
        setEditing({
          section: 'preventive',
          index: draft.proposedPreventives.length,
        });
        break;
      case 'weight':
        updateDraft({
          proposedWeightEntries: [
            ...draft.proposedWeightEntries,
            blankWeight(),
          ],
        });
        setEditing({
          section: 'weight',
          index: draft.proposedWeightEntries.length,
        });
        break;
      case 'symptoms':
        updateDraft({
          proposedSymptoms: [...draft.proposedSymptoms, blankSymptom()],
        });
        setEditing({
          section: 'symptom',
          index: draft.proposedSymptoms.length,
        });
        break;
      case 'conditions':
        updateDraft({
          proposedConditions: [...draft.proposedConditions, blankCondition()],
        });
        setEditing({
          section: 'condition',
          index: draft.proposedConditions.length,
        });
        break;
      case 'expense':
        updateDraft({
          proposedExpenses: [...draft.proposedExpenses, blankExpense()],
        });
        setEditing({
          section: 'expense',
          index: draft.proposedExpenses.length,
        });
        break;
    }
    setAddedItemKeys((current) =>
      new Set(current).add(getItemKey(section, nextIndex)),
    );
    setExpanded(section);
    setReviewed((current) => new Set(current).add(section));
  };

  const countNewItems = (
    length: number,
    key: ArrayIncludeKey,
    selectedIds?: (string | null)[],
  ) =>
    Array.from({ length }, (_, index) => index).filter(
      (index) => isIncluded(key, index) && !selectedIds?.[index],
    ).length;
  const newCount =
    countNewItems(draft.proposedCats.length, 'includeCats', selections.catIds) +
    countNewItems(
      draft.proposedClinics.length,
      'includeClinics',
      selections.clinicIds,
    ) +
    countNewItems(
      draft.proposedVisits.length,
      'includeVisits',
      selections.visitIds,
    ) +
    countNewItems(
      draft.proposedVaccinations.length,
      'includeVaccinations',
      selections.vaccinationIds,
    ) +
    countNewItems(
      draft.proposedPreventives.length,
      'includePreventives',
      selections.preventiveIds,
    ) +
    draft.proposedWeightEntries.filter((_, index) =>
      isIncluded('includeWeightEntries', index),
    ).length +
    draft.proposedSymptoms.filter((_, index) =>
      isIncluded('includeSymptoms', index),
    ).length +
    countNewItems(
      draft.proposedConditions.length,
      'includeConditions',
      selections.conditionIds,
    ) +
    draft.proposedExpenses.filter((_, index) =>
      isIncluded('includeExpenses', index),
    ).length;
  const duplicateCount =
    likelyDuplicateVaccinations.filter(Boolean).length +
    likelyDuplicatePreventives.filter(Boolean).length +
    likelyDuplicateWeightEntries.filter(Boolean).length +
    likelyDuplicateSymptoms.filter(Boolean).length +
    likelyDuplicateExpenses.filter(Boolean).length;

  const handleConfirm = async () => {
    setError(null);
    setIsSubmitting(true);

    const selectedRecordType: Exclude<HealthRecordType, 'custom'> =
      recordTypeChoice.value === 'custom' ||
      recordTypeChoice.value === NEW_TYPE_VALUE
        ? (draft.proposedRecordType ?? 'vet_paperwork')
        : recordTypeChoice.value;

    try {
      await dispatch(
        updateIngestionDraft({
          householdId,
          draftId: draft.id,
          changes: { proposedRecordType: selectedRecordType },
        }),
      ).unwrap();
      await dispatch(
        confirmIngestionDraft({
          householdId,
          draftId: draft.id,
          uid,
          selections,
          file,
          recordTypeChoice,
          recordLabel,
        }),
      ).unwrap();
      onClose();
    } catch (submissionError) {
      setError(
        typeof submissionError === 'string'
          ? submissionError
          : 'Unable to confirm this document.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDiscard = async () => {
    const confirmed = await confirm({
      title: 'Discard document',
      message:
        'Are you sure you want to discard this document? Nothing will be saved.',
      destructive: true,
    });

    if (!confirmed) {
      return;
    }

    setIsSubmitting(true);
    try {
      await dispatch(
        discardIngestionDraft({ householdId, draftId: draft.id }),
      ).unwrap();
      onClose();
    } catch (discardError) {
      setError(
        typeof discardError === 'string'
          ? discardError
          : 'Unable to discard this document.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const { option } = DropdownMenuFactories;
  const addItemMenuItems = (Object.keys(SECTION_LABELS) as ReviewSection[]).map(
    (section) =>
      option({ label: SECTION_SINGULAR_LABELS[section], value: section }),
  );

  return (
    <Modal
      id={dialogId}
      isOpen={isOpen}
      onClose={onDialogClose}
      title='Review extracted records'
      className='w-full sm:max-w-2xl sm:min-w-xl'
    >
      <div className='space-y-3'>
        <p className='text-muted-foreground text-sm'>
          {draft.sourceFileName}
          {draft.confidence !== null && (
            <>
              {' · '}
              <span className={getConfidenceClassName(draft.confidence)}>
                {Math.round(draft.confidence * 100)}% confidence
              </span>
            </>
          )}
        </p>
        <p className='text-muted-foreground text-xs'>
          Extracted as of{' '}
          {new Date(draft.createdAt).toLocaleDateString(undefined, {
            month: 'long',
            day: 'numeric',
            year: 'numeric',
          })}{' '}
          — only events on or before this date were proposed.
        </p>
        <div className='flex flex-wrap items-center justify-between gap-2'>
          <ReviewProgressPills
            sections={sectionsWithContent}
            reviewed={reviewed}
            expanded={expanded}
            onSelect={(section) =>
              section === 'all' ? expandAllSections() : toggleSection(section)
            }
          />
          <p className='text-sm'>
            <span className='text-success'>
              {newCount} new item{newCount === 1 ? '' : 's'}
            </span>
            {duplicateCount > 0 && (
              <span className='text-warning'>
                {' · '}
                {duplicateCount} duplicate{duplicateCount === 1 ? '' : 's'}{' '}
                detected
              </span>
            )}
          </p>
          <DropdownMenu
            items={addItemMenuItems}
            onItemSelect={(value) => addBlankItem(value as ReviewSection)}
            placement='bottom'
            alignment='end'
            offset={8}
            trigger={
              <Button
                type='button'
                variant='link'
                size='sm'
                className={join(mutedLinkClassName, 'gap-1')}
              >
                <Plus className='h-3.5 w-3.5' /> Add item{' '}
                <ChevronDown className='h-3.5 w-3.5' />
              </Button>
            }
          />
        </div>
      </div>

      <div className='mt-3 max-h-[65vh] min-h-[40vh] space-y-3 overflow-y-auto pr-1'>
        {draft.proposedCats.length > 0 && (
          <Section
            title='Cats'
            section='cat'
            expanded={expanded}
            onToggle={toggleSection}
          >
            {draft.proposedCats.map((cat, index) => {
              const existingCat = cats.find(
                (candidate) => candidate.id === selections.catIds?.[index],
              );
              const catSummary = existingCat
                ? [
                    existingCat.name,
                    existingCat.breed,
                    getOptionLabel(SEX_OPTIONS, existingCat.sex),
                  ]
                    .filter(Boolean)
                    .join(' · ')
                : [
                    cat.name || 'New cat',
                    cat.breed,
                    cat.sex ? getOptionLabel(SEX_OPTIONS, cat.sex) : null,
                  ]
                    .filter(Boolean)
                    .join(' · ');

              return (
                <div
                  key={index}
                  className='border-border space-y-2 rounded-md border p-2'
                >
                  <div className='flex items-center justify-between gap-2'>
                    <IncludeToggle
                      included={isIncluded('includeCats', index)}
                      onToggle={() => toggleArrayInclude('includeCats', index)}
                    />
                    <div className='flex items-center gap-2'>
                      <ReviewStatusBadge
                        label={selections.catIds?.[index] ? 'Matched' : 'New'}
                        message={
                          selections.catIds?.[index]
                            ? 'This proposal is linked to the existing cat. Edit it to create a new cat instead.'
                            : 'This proposal will create a new cat.'
                        }
                        variant='success'
                        badgePlacement='right'
                      />
                      <EditPencilButton
                        editing={isEditing('cat', index)}
                        onClick={() => toggleTargetEditing('cat', index)}
                        onDelete={
                          isAddedItem('cat', index)
                            ? () => removeItem('cat', index)
                            : undefined
                        }
                      />
                    </div>
                  </div>
                  {isEditing('cat', index) &&
                  isPickingExisting('cat', index) ? (
                    <>
                      <AppSelect
                        options={cats.map((existingCat) => ({
                          text: existingCat.name,
                          value: existingCat.id,
                        }))}
                        value={selections.catIds?.[index] ?? ''}
                        placeholder='Select an existing cat'
                        onChange={(value) =>
                          setSelections((current) => {
                            const values = [...(current.catIds ?? [])];
                            values[index] = value || null;
                            return { ...current, catIds: values };
                          })
                        }
                      />
                      <Button
                        type='button'
                        variant='link'
                        size='sm'
                        className={mutedLinkClassName}
                        onClick={() => stopPickingExisting('cat', index)}
                      >
                        Enter a new name instead
                      </Button>
                    </>
                  ) : isEditing('cat', index) ? (
                    <>
                      <Input
                        value={cat.name}
                        aria-label='Proposed cat name'
                        placeholder='Cat name'
                        onChange={(event) =>
                          updateCatAt(index, { name: event.target.value })
                        }
                      />
                      <div className='grid grid-cols-2 gap-2'>
                        <Input
                          value={cat.breed ?? ''}
                          placeholder='Breed'
                          onChange={(event) =>
                            updateCatAt(index, {
                              breed: event.target.value || null,
                            })
                          }
                        />
                        <AppSelect
                          options={SEX_OPTIONS}
                          value={cat.sex ?? 'unknown'}
                          onChange={(value) =>
                            updateCatAt(index, { sex: value as CatSex })
                          }
                        />
                      </div>
                      {cats.length > 0 && (
                        <Button
                          type='button'
                          variant='link'
                          size='sm'
                          className={mutedLinkClassName}
                          onClick={() => startPickingExisting('cat', index)}
                        >
                          Choose from existing instead
                        </Button>
                      )}
                    </>
                  ) : (
                    <p className='text-sm'>{catSummary}</p>
                  )}
                </div>
              );
            })}
          </Section>
        )}

        {draft.proposedClinics.length > 0 && (
          <Section
            title='Vet clinics'
            section='clinic'
            expanded={expanded}
            onToggle={toggleSection}
          >
            {draft.proposedClinics.map((clinic, index) => {
              const existingClinic = clinics.find(
                (candidate) => candidate.id === selections.clinicIds?.[index],
              );
              const clinicSummary = existingClinic
                ? [
                    existingClinic.name,
                    existingClinic.phone,
                    existingClinic.address,
                  ]
                    .filter(Boolean)
                    .join(' · ')
                : [clinic.name || 'New clinic', clinic.phone, clinic.address]
                    .filter(Boolean)
                    .join(' · ');

              return (
                <div
                  key={index}
                  className='border-border space-y-2 rounded-md border p-2'
                >
                  <div className='flex items-center justify-between gap-2'>
                    <IncludeToggle
                      included={isIncluded('includeClinics', index)}
                      onToggle={() =>
                        toggleArrayInclude('includeClinics', index)
                      }
                    />
                    <div className='flex items-center gap-2'>
                      <ReviewStatusBadge
                        label={
                          selections.clinicIds?.[index] ? 'Matched' : 'New'
                        }
                        message={
                          selections.clinicIds?.[index]
                            ? 'This proposal is linked to the existing clinic. Edit it to create a new clinic instead.'
                            : 'This proposal will create a new clinic.'
                        }
                        variant='success'
                        badgePlacement='right'
                      />
                      <EditPencilButton
                        editing={isEditing('clinic', index)}
                        onClick={() => toggleTargetEditing('clinic', index)}
                        onDelete={
                          isAddedItem('clinic', index)
                            ? () => removeItem('clinic', index)
                            : undefined
                        }
                      />
                    </div>
                  </div>
                  {isEditing('clinic', index) &&
                  isPickingExisting('clinic', index) ? (
                    <>
                      <AppSelect
                        options={clinics.map((existingClinic) => ({
                          text: existingClinic.name,
                          value: existingClinic.id,
                        }))}
                        value={selections.clinicIds?.[index] ?? ''}
                        placeholder='Select an existing clinic'
                        onChange={(value) =>
                          setSelections((current) => {
                            const values = [...(current.clinicIds ?? [])];
                            values[index] = value || null;
                            return { ...current, clinicIds: values };
                          })
                        }
                      />
                      <Button
                        type='button'
                        variant='link'
                        size='sm'
                        className={mutedLinkClassName}
                        onClick={() => stopPickingExisting('clinic', index)}
                      >
                        Enter a new name instead
                      </Button>
                    </>
                  ) : isEditing('clinic', index) ? (
                    <>
                      <Input
                        value={clinic.name}
                        aria-label='Proposed clinic name'
                        placeholder='Clinic name'
                        onChange={(event) =>
                          updateClinicAt(index, { name: event.target.value })
                        }
                      />
                      <div className='grid grid-cols-2 gap-2'>
                        <Input
                          value={clinic.phone ?? ''}
                          placeholder='Phone'
                          onChange={(event) =>
                            updateClinicAt(index, {
                              phone: event.target.value || null,
                            })
                          }
                        />
                        <Input
                          value={clinic.email ?? ''}
                          placeholder='Email'
                          onChange={(event) =>
                            updateClinicAt(index, {
                              email: event.target.value || null,
                            })
                          }
                        />
                      </div>
                      <Input
                        value={clinic.address ?? ''}
                        placeholder='Address'
                        onChange={(event) =>
                          updateClinicAt(index, {
                            address: event.target.value || null,
                          })
                        }
                      />
                      {clinics.length > 0 && (
                        <Button
                          type='button'
                          variant='link'
                          size='sm'
                          className={mutedLinkClassName}
                          onClick={() => startPickingExisting('clinic', index)}
                        >
                          Choose from existing instead
                        </Button>
                      )}
                    </>
                  ) : (
                    <p className='text-sm'>{clinicSummary}</p>
                  )}
                </div>
              );
            })}
          </Section>
        )}

        {draft.proposedVisits.length > 0 && (
          <Section
            title='Visits'
            section='visit'
            expanded={expanded}
            onToggle={toggleSection}
          >
            {draft.proposedVisits.map((visit, index) => (
              <div
                key={index}
                className='border-border space-y-2 rounded-md border p-2'
              >
                <div className='flex items-center justify-between gap-2'>
                  <IncludeToggle
                    included={isIncluded('includeVisits', index)}
                    onToggle={() => toggleArrayInclude('includeVisits', index)}
                  />
                  <div className='flex items-center gap-2'>
                    <ReviewStatusBadge
                      label={selections.visitIds?.[index] ? 'Matched' : 'New'}
                      message={
                        selections.visitIds?.[index]
                          ? 'This proposal will complete the matching scheduled visit.'
                          : 'This proposal will create a new visit.'
                      }
                      variant='success'
                      badgePlacement='right'
                    />
                    <EditPencilButton
                      editing={isEditing('visit', index)}
                      onClick={() => toggleEditing('visit', index)}
                      onDelete={
                        isAddedItem('visit', index)
                          ? () => removeItem('visit', index)
                          : undefined
                      }
                    />
                  </div>
                </div>
                {isEditing('visit', index) ? (
                  <div className='space-y-2'>
                    <div className='flex flex-col gap-2 sm:flex-row'>
                      <DateInput
                        value={toLocalDateInputValue(visit.scheduledAt)}
                        onChange={(event) => {
                          const scheduledAt = withUpdatedDate(
                            visit.scheduledAt,
                            event.target.value,
                          );
                          if (scheduledAt !== undefined) {
                            updateVisitAt(index, { scheduledAt });
                          }
                        }}
                      />
                      <Input
                        type='time'
                        value={toLocalTimeInputValue(visit.scheduledAt)}
                        onChange={(event) => {
                          const scheduledAt = withUpdatedTime(
                            visit.scheduledAt,
                            event.target.value,
                          );
                          if (scheduledAt !== undefined) {
                            updateVisitAt(index, { scheduledAt });
                          }
                        }}
                      />
                      <AppSelect
                        options={REASON_OPTIONS}
                        value={visit.reason}
                        onChange={(value) =>
                          updateVisitAt(index, { reason: value as VisitReason })
                        }
                      />
                    </div>
                    {visit.reason === 'custom' && (
                      <Input
                        value={visit.customReasonLabel ?? ''}
                        placeholder='Custom reason'
                        onChange={(event) =>
                          updateVisitAt(index, {
                            customReasonLabel: event.target.value || null,
                          })
                        }
                      />
                    )}
                    <Input
                      value={visit.clinicName ?? ''}
                      placeholder='Clinic name'
                      onChange={(event) =>
                        updateVisitAt(index, {
                          clinicName: event.target.value || null,
                        })
                      }
                    />
                    <CatNamesEditor
                      catNames={visit.catNames}
                      cats={cats}
                      onChange={(catNames) =>
                        updateVisitAt(index, { catNames })
                      }
                    />
                  </div>
                ) : (
                  <p className='text-muted-foreground text-sm'>
                    {formatDateTime(visit.scheduledAt)} ·{' '}
                    {visit.reason === 'custom'
                      ? visit.customReasonLabel ||
                        getOptionLabel(REASON_OPTIONS, visit.reason)
                      : getOptionLabel(REASON_OPTIONS, visit.reason)}
                    {visit.catNames.length > 0 &&
                      ` · ${visit.catNames.join(', ')}`}
                    {visit.clinicName && ` · ${visit.clinicName}`}
                  </p>
                )}
                {selections.visitIds?.[index] && (
                  <ReviewStatusBadge
                    label='Matched visit'
                    message={`This will mark the visit on ${formatDateTime(
                      visits.find(
                        (existingVisit) =>
                          existingVisit.id === selections.visitIds?.[index],
                      )?.scheduledAt ?? visit.scheduledAt,
                    )} completed instead of creating another visit.`}
                    variant='success'
                    badgePlacement='left'
                  />
                )}
                {selections.visitIds?.[index] && (
                  <Button
                    type='button'
                    variant='link'
                    size='sm'
                    className={mutedLinkClassName}
                    onClick={() =>
                      setSelections((current) => {
                        const values = [...(current.visitIds ?? [])];
                        values[index] = null;
                        return { ...current, visitIds: values };
                      })
                    }
                  >
                    Create a new visit instead
                  </Button>
                )}
                {isEditingVisitNotes(index) ? (
                  <Input
                    value={visit.notes ?? ''}
                    placeholder='Visit notes'
                    onChange={(event) =>
                      updateVisitAt(index, { notes: event.target.value })
                    }
                  />
                ) : (
                  <div className='space-y-1'>
                    {visit.notes && <p className='text-sm'>{visit.notes}</p>}
                    <Button
                      type='button'
                      variant='link'
                      size='sm'
                      className={mutedLinkClassName}
                      onClick={() => startEditingVisitNotes(index)}
                    >
                      {visit.notes ? 'Edit notes' : '+ Add notes'}
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </Section>
        )}

        {draft.proposedVaccinations.length > 0 && (
          <Section
            title='Vaccinations'
            section='vaccinations'
            expanded={expanded}
            onToggle={toggleSection}
          >
            {draft.proposedVaccinations.map((item, index) => (
              <div
                key={index}
                className='border-border space-y-2 rounded-md border p-2'
              >
                <div className='flex items-center justify-between gap-2'>
                  <IncludeToggle
                    included={isIncluded('includeVaccinations', index)}
                    onToggle={() =>
                      toggleArrayInclude('includeVaccinations', index)
                    }
                  />
                  <EditPencilButton
                    editing={isEditing('vaccination', index)}
                    onClick={() => toggleEditing('vaccination', index)}
                    onDelete={
                      isAddedItem('vaccinations', index)
                        ? () => removeItem('vaccinations', index)
                        : undefined
                    }
                  />
                </div>
                {isEditing('vaccination', index) ? (
                  <div className='space-y-2'>
                    <div className='flex flex-col gap-2 sm:flex-row'>
                      <Input
                        value={item.name}
                        aria-label='Vaccination name'
                        onChange={(event) =>
                          updateVaccinationAt(index, {
                            name: event.target.value,
                          })
                        }
                      />
                      <DateInput
                        value={toLocalDateInputValue(item.administeredAt)}
                        onChange={(event) => {
                          const administeredAt = withUpdatedDate(
                            item.administeredAt,
                            event.target.value,
                          );
                          if (administeredAt !== undefined) {
                            updateVaccinationAt(index, { administeredAt });
                          }
                        }}
                      />
                    </div>
                    <SingleCatSelect
                      catName={item.catName}
                      cats={cats}
                      onChange={(catName) =>
                        updateVaccinationAt(index, { catName })
                      }
                    />
                  </div>
                ) : (
                  <span>
                    {item.name} · {formatDate(item.administeredAt)}
                    {item.catName && ` · ${item.catName}`}
                  </span>
                )}
                <ReviewStatusBadge
                  label={
                    likelyDuplicateVaccinations[index]
                      ? 'Potential duplicate'
                      : selections.vaccinationIds?.[index]
                        ? 'Adds dose'
                        : 'New'
                  }
                  message={
                    likelyDuplicateVaccinations[index]
                      ? 'This vaccination matches an existing dose for the same cat and administration time. Turn off Include to skip it, or leave it on to append it anyway.'
                      : selections.vaccinationIds?.[index]
                        ? 'This administration will be appended to the existing vaccination dose history.'
                        : 'This proposal will create a new vaccination record.'
                  }
                  variant={
                    likelyDuplicateVaccinations[index] ? 'warning' : 'success'
                  }
                  className='ml-2'
                  badgePlacement='left'
                />
                {selections.vaccinationIds?.[index] && (
                  <Button
                    type='button'
                    variant='link'
                    size='sm'
                    className={mutedLinkClassName}
                    onClick={() =>
                      setSelections((current) => {
                        const values = [...(current.vaccinationIds ?? [])];
                        values[index] = null;
                        return { ...current, vaccinationIds: values };
                      })
                    }
                  >
                    Create a new vaccination record instead
                  </Button>
                )}
              </div>
            ))}
          </Section>
        )}

        {draft.proposedPreventives.length > 0 && (
          <Section
            title='Preventives'
            section='preventives'
            expanded={expanded}
            onToggle={toggleSection}
          >
            {draft.proposedPreventives.map((item, index) => (
              <div
                key={index}
                className='border-border space-y-2 rounded-md border p-2'
              >
                <div className='flex items-center justify-between gap-2'>
                  <IncludeToggle
                    included={isIncluded('includePreventives', index)}
                    onToggle={() =>
                      toggleArrayInclude('includePreventives', index)
                    }
                  />
                  <EditPencilButton
                    editing={isEditing('preventive', index)}
                    onClick={() => toggleEditing('preventive', index)}
                    onDelete={
                      isAddedItem('preventives', index)
                        ? () => removeItem('preventives', index)
                        : undefined
                    }
                  />
                </div>
                {isEditing('preventive', index) ? (
                  <div className='space-y-2'>
                    <div className='flex flex-col gap-2 sm:flex-row'>
                      <Input
                        value={item.name}
                        aria-label='Preventive name'
                        onChange={(event) =>
                          updatePreventiveAt(index, {
                            name: event.target.value,
                          })
                        }
                      />
                      <DateInput
                        value={toLocalDateInputValue(item.administeredAt)}
                        onChange={(event) => {
                          const administeredAt = withUpdatedDate(
                            item.administeredAt,
                            event.target.value,
                          );
                          if (administeredAt !== undefined) {
                            updatePreventiveAt(index, { administeredAt });
                          }
                        }}
                      />
                    </div>
                    <CatNamesEditor
                      catNames={item.catNames}
                      cats={cats}
                      onChange={(catNames) =>
                        updatePreventiveAt(index, { catNames })
                      }
                    />
                  </div>
                ) : (
                  <span>
                    {item.name} · {formatDate(item.administeredAt)}
                    {item.catNames.length > 0 &&
                      ` · ${item.catNames.join(', ')}`}
                  </span>
                )}
                <ReviewStatusBadge
                  label={
                    likelyDuplicatePreventives[index]
                      ? 'Potential duplicate'
                      : selections.preventiveIds?.[index]
                        ? 'Adds dose'
                        : 'New'
                  }
                  message={
                    likelyDuplicatePreventives[index]
                      ? 'This preventive matches an existing dose for the same cat(s) and administration time. Turn off Include to skip it, or leave it on to append it anyway.'
                      : selections.preventiveIds?.[index]
                        ? 'This administration will be appended to the existing preventive dose history.'
                        : 'This proposal will create a new preventive record.'
                  }
                  variant={
                    likelyDuplicatePreventives[index] ? 'warning' : 'success'
                  }
                  className='ml-2'
                  badgePlacement='left'
                />
                {selections.preventiveIds?.[index] && (
                  <Button
                    type='button'
                    variant='link'
                    size='sm'
                    className={mutedLinkClassName}
                    onClick={() =>
                      setSelections((current) => {
                        const values = [...(current.preventiveIds ?? [])];
                        values[index] = null;
                        return { ...current, preventiveIds: values };
                      })
                    }
                  >
                    Create a new preventive record instead
                  </Button>
                )}
              </div>
            ))}
          </Section>
        )}

        {draft.proposedWeightEntries.length > 0 && (
          <Section
            title='Weight'
            section='weight'
            expanded={expanded}
            onToggle={toggleSection}
          >
            {draft.proposedWeightEntries.map((item, index) => (
              <div
                key={index}
                className='border-border space-y-2 rounded-md border p-2'
              >
                <div className='flex items-center justify-between gap-2'>
                  <IncludeToggle
                    included={isIncluded('includeWeightEntries', index)}
                    onToggle={() =>
                      toggleArrayInclude('includeWeightEntries', index)
                    }
                  />
                  <div className='flex items-center gap-2'>
                    <ReviewStatusBadge
                      label={
                        likelyDuplicateWeightEntries[index]
                          ? 'Potential duplicate'
                          : 'New'
                      }
                      message={
                        likelyDuplicateWeightEntries[index]
                          ? 'This matches an existing measurement for this cat within one day. Turn off Include to skip it.'
                          : 'This proposal will create a new weight entry.'
                      }
                      variant={
                        likelyDuplicateWeightEntries[index]
                          ? 'warning'
                          : 'success'
                      }
                      badgePlacement='right'
                    />
                    <EditPencilButton
                      editing={isEditing('weight', index)}
                      onClick={() => toggleEditing('weight', index)}
                      onDelete={
                        isAddedItem('weight', index)
                          ? () => removeItem('weight', index)
                          : undefined
                      }
                    />
                  </div>
                </div>
                {isEditing('weight', index) ? (
                  <div className='space-y-2'>
                    <div className='flex flex-col gap-2 sm:flex-row'>
                      <Input
                        type='number'
                        value={item.weight}
                        aria-label='Weight'
                        onChange={(event) =>
                          updateWeightAt(index, {
                            weight: Number(event.target.value),
                          })
                        }
                      />
                      <DateInput
                        value={toLocalDateInputValue(item.measuredAt)}
                        onChange={(event) => {
                          const measuredAt = withUpdatedDate(
                            item.measuredAt,
                            event.target.value,
                          );
                          if (measuredAt !== undefined) {
                            updateWeightAt(index, { measuredAt });
                          }
                        }}
                      />
                    </div>
                    <SingleCatSelect
                      catName={item.catName}
                      cats={cats}
                      onChange={(catName) => updateWeightAt(index, { catName })}
                    />
                  </div>
                ) : (
                  <span>
                    {item.weight} {item.unit} · {formatDate(item.measuredAt)}
                    {item.catName && ` · ${item.catName}`}
                  </span>
                )}
              </div>
            ))}
          </Section>
        )}

        {draft.proposedSymptoms.length > 0 && (
          <Section
            title='Symptoms'
            section='symptoms'
            expanded={expanded}
            onToggle={toggleSection}
          >
            {draft.proposedSymptoms.map((item, index) => (
              <div
                key={index}
                className='border-border space-y-2 rounded-md border p-2'
              >
                <div className='flex items-center justify-between gap-2'>
                  <IncludeToggle
                    included={isIncluded('includeSymptoms', index)}
                    onToggle={() =>
                      toggleArrayInclude('includeSymptoms', index)
                    }
                  />
                  <div className='flex items-center gap-2'>
                    <ReviewStatusBadge
                      label={
                        likelyDuplicateSymptoms[index]
                          ? 'Potential duplicate'
                          : 'New'
                      }
                      message={
                        likelyDuplicateSymptoms[index]
                          ? 'The same symptom was already logged for this cat recently. Turn off Include to skip it.'
                          : 'This proposal will create a new symptom.'
                      }
                      variant={
                        likelyDuplicateSymptoms[index] ? 'warning' : 'success'
                      }
                      badgePlacement='right'
                    />
                    <EditPencilButton
                      editing={isEditing('symptom', index)}
                      onClick={() => toggleEditing('symptom', index)}
                      onDelete={
                        isAddedItem('symptoms', index)
                          ? () => removeItem('symptoms', index)
                          : undefined
                      }
                    />
                  </div>
                </div>
                {isEditing('symptom', index) ? (
                  <Input
                    value={item.description}
                    aria-label='Symptom description'
                    onChange={(event) =>
                      updateSymptomAt(index, {
                        description: event.target.value,
                      })
                    }
                  />
                ) : (
                  <span>
                    {item.description}
                    {item.catName && ` · ${item.catName}`}
                  </span>
                )}
              </div>
            ))}
          </Section>
        )}

        {draft.proposedConditions.length > 0 && (
          <Section
            title='Conditions'
            section='conditions'
            expanded={expanded}
            onToggle={toggleSection}
          >
            {draft.proposedConditions.map((item, index) => (
              <div
                key={index}
                className='border-border space-y-2 rounded-md border p-2'
              >
                <div className='flex items-center justify-between gap-2'>
                  <IncludeToggle
                    included={isIncluded('includeConditions', index)}
                    onToggle={() =>
                      toggleArrayInclude('includeConditions', index)
                    }
                  />
                  <div className='flex items-center gap-2'>
                    <ReviewStatusBadge
                      label={
                        selections.conditionIds?.[index]
                          ? 'Existing condition'
                          : matchedLibraryConditionIds[index]
                            ? 'Library match'
                            : 'New'
                      }
                      message={
                        selections.conditionIds?.[index]
                          ? 'The visit will be linked to the existing ongoing condition.'
                          : matchedLibraryConditionIds[index]
                            ? 'This proposal will use the matching shared condition-library entry.'
                            : 'This proposal will create a new custom condition.'
                      }
                      variant='success'
                      badgePlacement='right'
                    />
                    <EditPencilButton
                      editing={isEditing('condition', index)}
                      onClick={() => toggleEditing('condition', index)}
                      onDelete={
                        isAddedItem('conditions', index)
                          ? () => removeItem('conditions', index)
                          : undefined
                      }
                    />
                  </div>
                </div>
                {isEditing('condition', index) ? (
                  <Input
                    value={item.name}
                    aria-label='Condition name'
                    onChange={(event) =>
                      updateConditionAt(index, { name: event.target.value })
                    }
                  />
                ) : (
                  <span>
                    {item.name}
                    {item.catName && ` · ${item.catName}`}
                  </span>
                )}
                {(selections.conditionIds?.[index] ||
                  matchedLibraryConditionIds[index]) && (
                  <Button
                    type='button'
                    variant='link'
                    size='sm'
                    className={mutedLinkClassName}
                    onClick={() =>
                      setSelections((current) => {
                        const values = [...(current.conditionIds ?? [])];
                        const libraryValues = [
                          ...(current.conditionLibraryIds ?? []),
                        ];
                        values[index] = null;
                        libraryValues[index] = null;
                        return {
                          ...current,
                          conditionIds: values,
                          conditionLibraryIds: libraryValues,
                        };
                      })
                    }
                  >
                    Create a new custom condition instead
                  </Button>
                )}
              </div>
            ))}
          </Section>
        )}

        {draft.proposedExpenses.length > 0 && (
          <Section
            title='Expenses'
            section='expense'
            expanded={expanded}
            onToggle={toggleSection}
          >
            {draft.proposedExpenses.map((expense, expenseIndex) => {
              const amount = expense.items.reduce(
                (sum, item) => sum + item.amount,
                0,
              );
              return (
                <div
                  key={expenseIndex}
                  className='border-border space-y-2 rounded-md border p-2'
                >
                  <div className='flex items-center justify-between gap-2'>
                    <IncludeToggle
                      included={isIncluded('includeExpenses', expenseIndex)}
                      onToggle={() =>
                        toggleArrayInclude('includeExpenses', expenseIndex)
                      }
                    />
                    <div className='flex items-center gap-2'>
                      <ReviewStatusBadge
                        label={
                          likelyDuplicateExpenses[expenseIndex]
                            ? 'Potential duplicate'
                            : 'New'
                        }
                        message={
                          likelyDuplicateExpenses[expenseIndex]
                            ? 'This expense matches an existing charge for the same cat(s), date, total, and line-item breakdown. Turn off Include to skip it.'
                            : 'This proposal will create a new expense.'
                        }
                        variant={
                          likelyDuplicateExpenses[expenseIndex]
                            ? 'warning'
                            : 'success'
                        }
                        badgePlacement='right'
                      />
                      <EditPencilButton
                        editing={isEditing('expense', expenseIndex)}
                        onClick={() => toggleEditing('expense', expenseIndex)}
                        onDelete={
                          isAddedItem('expense', expenseIndex)
                            ? () => removeItem('expense', expenseIndex)
                            : undefined
                        }
                      />
                    </div>
                  </div>
                  <p className='text-sm'>
                    ${amount.toFixed(2)} · {formatDate(expense.incurredAt)}
                    {expense.catNames.length > 0 &&
                      ` · ${expense.catNames.join(', ')}`}
                  </p>
                  {isEditing('expense', expenseIndex) ? (
                    <div className='space-y-2'>
                      {expense.items.map((item, itemIndex) => (
                        <div
                          key={itemIndex}
                          className='flex flex-col gap-2 sm:flex-row'
                        >
                          <AppSelect
                            options={DEFAULT_EXPENSE_CATEGORIES.map(
                              (category) => ({
                                text: getExpenseCategoryLabel(category),
                                value: category,
                              }),
                            )}
                            value={item.category}
                            onChange={(value) =>
                              updateExpenseItemAt(expenseIndex, itemIndex, {
                                category: value,
                              })
                            }
                          />
                          <Input
                            value={item.label ?? ''}
                            placeholder='Line item label'
                            onChange={(event) =>
                              updateExpenseItemAt(expenseIndex, itemIndex, {
                                label: event.target.value,
                              })
                            }
                          />
                          <Input
                            type='number'
                            value={item.amount}
                            aria-label='Amount'
                            onChange={(event) =>
                              updateExpenseItemAt(expenseIndex, itemIndex, {
                                amount: Number(event.target.value),
                              })
                            }
                          />
                        </div>
                      ))}
                      <CatNamesEditor
                        catNames={expense.catNames}
                        cats={cats}
                        onChange={(catNames) =>
                          updateExpenseAt(expenseIndex, { catNames })
                        }
                      />
                    </div>
                  ) : (
                    expense.items.length > 1 && (
                      <ul className='text-muted-foreground space-y-1 text-sm'>
                        {expense.items.map((item, itemIndex) => (
                          <li key={itemIndex}>
                            {item.label ??
                              getExpenseCategoryLabel(item.category)}{' '}
                            · ${item.amount.toFixed(2)}
                          </li>
                        ))}
                      </ul>
                    )
                  )}
                </div>
              );
            })}
          </Section>
        )}

        {error && <p className='text-sm text-red-500'>{error}</p>}
      </div>

      <div className='border-border mt-3 space-y-2 border-t pt-3'>
        <IncludeToggle
          label='Save as a permanent health record'
          included={Boolean(file) && selections.saveAsRecord !== false}
          onToggle={() =>
            setSelections((current) => ({
              ...current,
              saveAsRecord: current.saveAsRecord === false,
            }))
          }
          disabled={!file}
        />
        <p className='text-muted-foreground text-sm'>
          {file
            ? 'Keep the uploaded file attached to the confirmed visit.'
            : "The original file isn't available to save — re-upload the document to keep it as a record."}
        </p>
        {file && selections.saveAsRecord !== false && (
          <>
            {recordLabelOpen ? (
              <Input
                value={recordLabel}
                aria-label='Record label'
                placeholder='e.g. Rabies certificate photo'
                onChange={(event) => setRecordLabel(event.target.value)}
              />
            ) : (
              <Button
                type='button'
                variant='link'
                size='sm'
                className={mutedLinkClassName}
                onClick={() => setRecordLabelOpen(true)}
              >
                + Add label
              </Button>
            )}
            <RecordTypeField
              value={recordTypeChoice}
              onValueChange={setRecordTypeChoice}
              householdId={householdId}
            />
          </>
        )}
      </div>

      <p className='text-muted-foreground mt-3 text-sm'>
        {newCount} new item{newCount === 1 ? '' : 's'} will be created.
      </p>
      <div className='mt-2 flex flex-wrap justify-between gap-2'>
        <div className='flex gap-2'>
          <Button
            type='button'
            variant='destructive'
            disabled={isSubmitting}
            onClick={() => void handleDiscard()}
          >
            Discard
          </Button>
          {onReRecord && (
            <Button
              type='button'
              variant='secondary'
              disabled={isSubmitting}
              onClick={onReRecord}
            >
              <Mic className='h-4 w-4' /> Re-record
            </Button>
          )}
        </div>
        <div className='flex gap-2'>
          <Button
            type='button'
            variant='secondary'
            disabled={isSubmitting}
            onClick={requestClose}
          >
            Cancel
          </Button>
          <Button
            type='button'
            loading={isSubmitting}
            onClick={() => void handleConfirm()}
          >
            Confirm
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export default IngestionDraftReviewModal;
