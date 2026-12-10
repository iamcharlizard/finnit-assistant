import * as React from 'react';

import { takePendingOpen, useOnOpenSyncSheet } from '@/lib/offline/sync-sheet-bus';
import { SyncSheet } from './sync-sheet';

/** Mounted once behind the session (`(app)/_layout`): the sync sheet `openSyncSheet()` asks for. */
export function SyncSheetHost() {
  // A request made before this mounted opens it at once.
  const [open, setOpen] = React.useState(() => takePendingOpen());
  useOnOpenSyncSheet(() => setOpen(true));
  if (!open) return null;
  return <SyncSheet onClose={() => setOpen(false)} />;
}
