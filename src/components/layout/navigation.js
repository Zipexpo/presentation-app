import {
  BookOpen,
  FileText,
  FileUp,
  Globe2,
  KeyRound,
  Layers3,
  LayoutDashboard,
  PlayCircle,
  Users,
} from 'lucide-react';

/** Role names as the app shows them. */
export const ROLE_TITLES = { admin: 'Quản trị', teacher: 'Giảng viên', student: 'Sinh viên' };

/** Sidebar of each role. `also` lists other paths that belong to an item (a topic's own page). */
export const NAV = {
  admin: [
    { href: '/admin', label: 'Tổng quan', icon: LayoutDashboard, exact: true },
    { href: '/admin/users', label: 'Người dùng', icon: Users },
    { href: '/admin/domains', label: 'Tên miền email', icon: Globe2 },
    { href: '/admin/management', label: 'Chủ đề & bài nộp', icon: Layers3 },
    { href: '/admin/presentation-sections', label: 'Phiên thuyết trình', icon: PlayCircle },
    { href: '/admin/api-keys', label: 'API key', icon: KeyRound },
    { href: '/admin/api-docs', label: 'Tài liệu API', icon: FileText },
  ],
  teacher: [
    { href: '/teacher', label: 'Tổng quan', icon: LayoutDashboard, exact: true },
    { href: '/teacher/classes', label: 'Lớp học', icon: Users },
    { href: '/teacher/topics', label: 'Chủ đề', icon: BookOpen, also: ['/teacher/topic/'] },
  ],
  student: [
    { href: '/student', label: 'Tổng quan', icon: LayoutDashboard, exact: true },
    // The list of open topics had no way in except a link from the teacher.
    { href: '/student/submit-project', label: 'Nộp bài', icon: FileUp },
  ],
};

export function isActive(item, pathname) {
  if (item.exact) return pathname === item.href;
  return (
    pathname === item.href ||
    pathname.startsWith(`${item.href}/`) ||
    (item.also || []).some((prefix) => pathname.startsWith(prefix))
  );
}

/** Which role's sidebar a page shows; null for the landing, sign-in and other public pages. */
export function areaFor(pathname, role) {
  if (pathname.startsWith('/admin')) return 'admin';
  if (pathname.startsWith('/teacher')) return 'teacher';
  if (pathname.startsWith('/student')) return 'student';
  if (pathname === '/profile' && NAV[role]) return role;
  return null;
}
