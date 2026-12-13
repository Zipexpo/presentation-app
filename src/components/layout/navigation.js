import {
  BookOpen,
  FileText,
  FileUp,
  Globe2,
  KeyRound,
  Layers3,
  LayoutDashboard,
  PlayCircle,
  ScanLine,
  Users,
} from 'lucide-react';

/** Role names as the app shows them. */
export const ROLE_TITLES = { admin: 'Quản trị', teacher: 'Giảng viên', student: 'Sinh viên' };

// Chụp phiếu chấm (src/app/paper): graders photograph the paper sheets they filled in. Its address
// was only printed on the sheets, so nothing in the app led there. Teachers grade on paper, and so
// do students (a blank Bảng chấm sheet).
const SCAN_SHEETS = { href: '/paper', label: 'Chụp phiếu chấm', icon: ScanLine };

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
    SCAN_SHEETS,
  ],
  student: [
    { href: '/student', label: 'Tổng quan', icon: LayoutDashboard, exact: true },
    // The list of open topics had no way in except a link from the teacher.
    { href: '/student/submit-project', label: 'Nộp bài', icon: FileUp },
    SCAN_SHEETS,
  ],
};

/** Pages outside the role areas that still show the user's own sidebar. */
export const OWN_AREA_PAGES = ['/profile', SCAN_SHEETS.href];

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
  if (OWN_AREA_PAGES.includes(pathname) && NAV[role]) return role;
  return null;
}
