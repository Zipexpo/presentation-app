'use client';

import { useState } from 'react';
import { PageHeader } from '@/components/app/PageHeader';
import { PresentationController } from '@/components/admin/PresentationController';
import { SessionList } from '@/components/admin/SessionList';

export default function PresentationSectionsPage() {
  const [activeSession, setActiveSession] = useState(null);

  return (
    <>
      <PageHeader
        title="Phiên thuyết trình"
        description="Theo dõi và điều khiển các phiên thuyết trình đang diễn ra."
      />

      {activeSession ? (
        <PresentationController
          session={activeSession}
          onClose={() => setActiveSession(null)}
        />
      ) : (
        <SessionList onSelectSession={setActiveSession} />
      )}
    </>
  );
}
