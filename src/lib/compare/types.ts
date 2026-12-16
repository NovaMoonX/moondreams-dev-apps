export type CompareTier = 'MUST' | 'NICE';

export type CompareTestKind = 'YES_NO' | 'AT_MOST' | 'AT_LEAST' | 'TIME_TO';

export interface ComparePlace {
  label: string;
  placeId: string | null;
  latitude: number;
  longitude: number;
}

export interface CompareCriterion {
  id: string;
  text: string;
  tier: CompareTier;
  kind: CompareTestKind;
  factKey: string | null;
  limit: number | null;
  place: ComparePlace | null;
  order: number;
  createdBy: string;
  createdAt: number;
  lastEditedAt: number;
}

export interface CompareSource {
  kind: 'TYPED' | 'LINK_PREVIEW' | 'READ' | 'WORKED_OUT';
  byUid: string | null;
  at: number;
  isConfirmed: boolean;
}

export interface CompareFact {
  value: number | boolean | null;
  source: CompareSource;
}

export interface CompareMark {
  state: 'MET' | 'NOT_MET';
  source: CompareSource;
}

export type ComparePricePeriod = 'TOTAL' | 'PER_UNIT';

export interface CompareCandidate {
  linkUrl: string | null;
  priceMinor: number | null;
  pricePeriod: ComparePricePeriod | null;
  currency: string | null;
  facts: Record<string, CompareFact>;
  location: ComparePlace | null;
  marks: Record<string, CompareMark>;
  isShortlisted: boolean;
  pickedAt: number | null;
}
