// Generated from src/apps/runway/engine/holderMoves.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
// STUB: replaced by the engine chunk.
import { getTransferCode } from './transferCodes.js';
import type { Cents, DateOnly, MoveRoute } from '../runwayTypes.js';

export const getHolderMoveCode = (moveId: string, route: MoveRoute) =>
  getTransferCode(moveId, route.fromAccountId, route.toAccountId);

export interface HolderMoveTodo {
  moveId: string;
  date: DateOnly;
  route: MoveRoute;
  cents: Cents;
  code: string;
  reached: { purchaseIds: string[]; date: DateOnly } | null;
}

export const getHolderMoveTodos = (): HolderMoveTodo[] => [];
