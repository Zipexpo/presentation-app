'use client';

import { useState } from 'react';
import { PageHeader } from '@/components/app/PageHeader';
import { JoinSessionForm } from '@/components/student/JoinSessionForm';
import { LiveFeedbackInterface } from '@/components/student/LiveFeedbackInterface';

export default function FeedbackPage() {
  const [session, setSession] = useState(null);
  const [studentInfo, setStudentInfo] = useState(null);

  return (
    <>
      <PageHeader
        title="Nhận xét trực tiếp"
        description="Tham gia phiên thuyết trình để gửi nhận xét trong lúc các nhóm trình bày."
      />
      {!session ? (
        <JoinSessionForm
          onJoin={(sessionData, studentData) => {
            setSession(sessionData);
            setStudentInfo(studentData);
          }}
        />
      ) : (
        <LiveFeedbackInterface
          session={session}
          studentInfo={studentInfo}
          onLeave={() => setSession(null)}
        />
      )}
    </>
  );
}
