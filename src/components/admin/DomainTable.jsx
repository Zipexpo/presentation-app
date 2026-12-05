'use client'

import { Globe2 } from 'lucide-react'
import { EmptyState } from '@/components/app/EmptyState'
import { LoadingState } from '@/components/app/LoadingState'

const ROLE_LABEL = { student: 'Sinh viên', teacher: 'Giảng viên', admin: 'Quản trị viên' }
const ROLE_PILL = {
  teacher: 'bg-blue-50 text-blue-700 ring-blue-200',
  student: 'bg-slate-50 text-slate-700 ring-slate-200',
}

export function DomainTable({ domains, loading }) {
  if (loading) {
    return <LoadingState label="Đang tải tên miền…" />
  }

  if (!domains?.length) {
    return (
      <div className="p-5 sm:p-6">
        <EmptyState icon={Globe2} title="Chưa có tên miền nào" description="Tên miền bạn thêm sẽ hiển thị ở đây." />
      </div>
    )
  }

  return (
    <div className="overflow-x-auto">
      <table className="ui-table">
        <thead>
          <tr>
            <th>Tên miền</th>
            <th>Vai trò</th>
            <th>Yêu cầu xác nhận email</th>
          </tr>
        </thead>
        <tbody>
          {domains.map((d) => (
            <tr key={d._id}>
              <td>
                <span className="font-medium text-slate-900">{d.domain}</span>
              </td>
              <td>
                <span
                  className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${
                    ROLE_PILL[d.role] ?? 'bg-slate-50 text-slate-700 ring-slate-200'
                  }`}
                >
                  {ROLE_LABEL[d.role] ?? d.role}
                </span>
              </td>
              <td>{d.requiresVerification ? 'Có' : 'Không'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
