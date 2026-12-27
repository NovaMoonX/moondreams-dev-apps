import { ART_PALETTE, ART_ROLES } from '@shared/waybi/art';

export const roleVariable = (role: string) => `--waybi-art-${role}`;

/** The roles' colours as CSS variables on `.waybi-page`, light and dark, from the shared palette. */
export const WAYBI_ART_CSS = [
  `.waybi-page{${ART_ROLES.map((role) => `${roleVariable(role)}:${ART_PALETTE.light[role]};`).join('')}}`,
  `.dark .waybi-page{${ART_ROLES.map((role) => `${roleVariable(role)}:${ART_PALETTE.dark[role]};`).join('')}}`,
].join('\n');
