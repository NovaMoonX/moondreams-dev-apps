import { getApps, initializeApp } from 'firebase-admin/app';
import { logger } from 'firebase-functions';
import { onSchedule } from 'firebase-functions/v2/scheduler';

import { mendCircleViews } from './circleViews.js';
import { adminStore } from './deletionAdmin.js';

if (getApps().length === 0) initializeApp();

/**
 * Once a day: puts right any copy of what a circle's people may see of each other that is missing or old. The first
 * run writes them for the circles made before there were any (circleViews.ts).
 */
export const mendWaybiCircleViews = onSchedule(
  {
    schedule: '35 5 * * *',
    timeZone: 'UTC',
    region: 'us-central1',
    timeoutSeconds: 540,
  },
  async () => {
    const result = await mendCircleViews(adminStore());
    if (result.failed > 0) logger.warn('waybi.circleViews.mendFailed', result);
    else logger.info('waybi.circleViews.mended', result);
  },
);
