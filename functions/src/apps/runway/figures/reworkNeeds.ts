import type { Firestore } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';

import type { Figures, FiguresInput } from '../engine/figures.js';
import { getNeedsYou, type NeedsYouItem } from '../engine/needsYou.js';
import { openCardStatement, type ReadSealed } from '../engine/openDocs.js';
import type {
  BillReminderDoc,
  CardStatementDoc,
  LinkDoc,
  OpenCardStatement,
} from '../runwayTypes.js';

export interface NeededRead {
  needs: NeedsYouItem[];
  statements: OpenCardStatement[];
  links: { id: string; status: string }[];
}

/** What Home asks of the person today, read the way the phone reads it (bank statements and links included); best effort, so a read that fails leaves the list empty and never fails the rework. */
export async function readNeedsYou(
  firestore: Firestore,
  planPath: string,
  read: ReadSealed,
  args: { input: FiguresInput; figures: Figures; recentFrom: number },
): Promise<NeededRead> {
  try {
    const [statementDocs, linkDocs, reminderDocs] = await Promise.all([
      firestore.collection(`${planPath}/cardStatements`).get(),
      firestore.collection(`${planPath}/links`).get(),
      firestore.collection(`${planPath}/billReminders`).get(),
    ]);
    const statements = (
      await Promise.all(
        statementDocs.docs.map((entry) =>
          openCardStatement(
            { ...entry.data(), id: entry.id } as CardStatementDoc,
            read,
          ).then(
            (opened) => [opened],
            () => [],
          ),
        ),
      )
    ).flat();
    const links = linkDocs.docs.map((entry) => ({
      id: entry.id,
      status: (entry.data() as Pick<LinkDoc, 'status'>).status,
    }));
    return {
      needs: getNeedsYou({
        ...args,
        statements,
        links,
        reminders: reminderDocs.docs.map(
          (entry) => entry.data() as BillReminderDoc,
        ),
      }),
      statements,
      links,
    };
  } catch (error) {
    logger.warn('runway.wallet.needsFailed', {
      reason: error instanceof Error ? error.message.slice(0, 200) : 'unknown',
    });
    return { needs: [], statements: [], links: [] };
  }
}
