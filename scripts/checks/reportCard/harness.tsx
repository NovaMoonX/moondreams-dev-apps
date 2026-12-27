import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createRoot } from 'react-dom/client';

import ReportDriveCard from '@/screens/admin/ReportDriveCard';
import { CANVAS_CLASS } from '@/ui/siteSurface';
import {
  REPORT_DRIVE_KEY,
  reportDriveFailureOptions,
} from '@lib/admin/reportDriveQueries';

import './harness.css';

const folderUrl = 'https://drive.google.com/drive/folders/example';
const CASES = {
  off: { state: 'off', folderUrl: null, oldFolderUrl: null },
  'off, wrong account': { state: 'off', folderUrl: null, oldFolderUrl: null },
  on: { state: 'on', folderUrl, oldFolderUrl: null },
  'signed out': { state: 'needsReconnect', folderUrl, oldFolderUrl: null },
  missing: { state: 'missing', folderUrl: null, oldFolderUrl: null },
  'old folder left': { state: 'on', folderUrl, oldFolderUrl: folderUrl },
};

createRoot(document.getElementById('root')!).render(
  <div className={`${CANVAS_CLASS} space-y-10 p-4`}>
    {Object.entries(CASES).map(([name, value]) => {
      const client = new QueryClient({
        defaultOptions: { queries: { staleTime: Infinity } },
      });
      client.setQueryData(REPORT_DRIVE_KEY, value);
      if (name.includes('wrong'))
        client.setQueryData(reportDriveFailureOptions().queryKey, {
          details: { reason: 'other-account' },
        });
      return (
        <QueryClientProvider key={name} client={client}>
          <div data-case={name}>
            <ReportDriveCard />
          </div>
        </QueryClientProvider>
      );
    })}
  </div>,
);
