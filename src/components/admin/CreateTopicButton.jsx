'use client';

import { Loader2, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useRoleSwitch } from '@/components/layout/RoleSwitch';

/**
 * Topics are created in teacher mode (an admin is also a teacher, see src/lib/roles.js): switch to
 * the teacher role and open the topic form. The button used to link to /admin/topics/create, a
 * page that never existed.
 */
export function CreateTopicButton() {
  const { roles, busy, choose } = useRoleSwitch();
  if (!roles.includes('teacher')) return null;

  return (
    <Button
      size="sm"
      disabled={busy}
      onClick={() => choose('teacher', '/teacher/topics')}
      title="Chuyển sang vai trò Giảng viên để tạo chủ đề"
    >
      {busy ? <Loader2 className="animate-spin" /> : <Plus />}
      Tạo chủ đề
    </Button>
  );
}
