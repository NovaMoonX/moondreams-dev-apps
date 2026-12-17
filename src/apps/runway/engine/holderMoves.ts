// STUB: replaced by the engine chunk.
import { getTransferCode } from '@apps/runway/engine/transferCodes';
import type { Cents, DateOnly, MoveRoute } from '@apps/runway/types';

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
