import type { Cat } from '../types';

/** A cat to pick from. The photo is asked for, so a list can't show initials for a cat who has a photo. */
export interface CatOption {
  label: string;
  value: string;
  photoURL: Cat['photoURL'];
}

export function getCatOptions(cats: Cat[]): CatOption[] {
  return cats.map((cat) => ({ label: cat.name, value: cat.id, photoURL: cat.photoURL }));
}
