'use client';

import { useState, useEffect } from 'react';
import { Globe2 } from 'lucide-react';
import { PageHeader } from '@/components/app/PageHeader';
import { Panel } from '@/components/app/Panel';
import { DomainTable } from '@/components/admin/DomainTable';
import { AddDomainForm } from '@/components/admin/AddDomainForm';

export default function DomainManagementPage() {
  const [domains, setDomains] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchDomains = async () => {
      try {
        const response = await fetch('/api/admin/domains');
        const data = await response.json();
        setDomains(data);
      } catch (error) {
        console.error('Failed to fetch domains:', error);
      } finally {
        setLoading(false);
      }
    };
    fetchDomains();
  }, []);

  // Errors go back to AddDomainForm, which shows them and keeps what was typed. They used to be
  // swallowed here, so the form cleared itself as if the domain had been added.
  const handleAddDomain = async (domainData) => {
    const response = await fetch('/api/admin/domains', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(domainData),
    });
    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(data.error || 'Không thêm được tên miền. Vui lòng thử lại.');
    }

    setDomains((prev) => [...prev, data]);
  };

  return (
    <>
      <PageHeader
        title="Tên miền email"
        description="Chọn tên miền email nào được nhận vai trò giảng viên hay sinh viên."
      />

      <div className="grid items-start gap-6 xl:grid-cols-3">
        <Panel title="Thêm tên miền">
          <AddDomainForm onSubmit={handleAddDomain} />
        </Panel>

        <Panel
          className="xl:col-span-2"
          title="Tên miền được phép"
          description={!loading && domains?.length ? `${domains.length} tên miền` : undefined}
          icon={Globe2}
          padded={false}
        >
          <DomainTable domains={domains} loading={loading} />
        </Panel>
      </div>
    </>
  );
}
