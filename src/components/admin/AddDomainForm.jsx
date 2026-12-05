'use client'

import { useState } from 'react'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

const ROLE_OPTIONS = [
  { value: 'student', label: 'Sinh viên' },
  { value: 'teacher', label: 'Giảng viên' },
]

export function AddDomainForm({ onSubmit }) {
  const [domain, setDomain] = useState('')
  const [role, setRole] = useState('teacher')
  const [requiresVerification, setRequiresVerification] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      await onSubmit({ domain, role, requiresVerification })
      setDomain('')
      setRole('teacher')
      setRequiresVerification(false)
    } catch (err) {
      setError(err.message || 'Không thêm được tên miền. Vui lòng thử lại.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="domain">Tên miền</Label>
        <Input
          id="domain"
          value={domain}
          onChange={(e) => setDomain(e.target.value)}
          placeholder="hcmus.edu.vn"
          required
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="role">Vai trò</Label>
        <select
          id="role"
          value={role}
          onChange={(e) => setRole(e.target.value)}
          className="h-9 w-full rounded-md border border-input bg-white/75 px-3 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        >
          {ROLE_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>
      <div className="flex items-start gap-2">
        <input
          id="requiresVerification"
          type="checkbox"
          checked={requiresVerification}
          onChange={(e) => setRequiresVerification(e.target.checked)}
          className="mt-0.5 h-4 w-4 shrink-0 accent-blue-600"
        />
        <Label htmlFor="requiresVerification" className="font-normal leading-snug text-slate-700">
          Yêu cầu xác nhận email cho tên miền này
        </Label>
      </div>

      {error && (
        <p className="rounded-xl border border-red-200 bg-red-50/80 px-4 py-3 text-sm text-red-700">{error}</p>
      )}

      <Button type="submit" disabled={loading}>
        <Plus />
        {loading ? 'Đang thêm…' : 'Thêm tên miền'}
      </Button>
    </form>
  )
}
