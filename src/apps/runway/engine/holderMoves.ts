// STUB
import type { MoveRoute } from '@apps/runway/types';

import { getTransferCode } from './transferCodes';

export const getHolderMoveCode = (moveId: string, route: MoveRoute) =>
  getTransferCode(moveId, route.fromAccountId, route.toAccountId);
