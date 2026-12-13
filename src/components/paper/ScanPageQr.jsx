'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Maximize2, QrCode } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Panel } from '@/components/app/Panel';
import { linkQr } from '@/lib/paper/linkQr';
import { scanPath } from '@/lib/paper/sheet';

function QrImage({ qr, label, className }) {
  return (
    <svg viewBox={`0 0 ${qr.size} ${qr.size}`} className={className} role="img" aria-label={label} shapeRendering="crispEdges">
      <rect width={qr.size} height={qr.size} fill="#fff" />
      <path d={qr.path} fill="#000" />
    </svg>
  );
}

/**
 * The address of Chụp phiếu chấm (/paper) as a QR code, for the screen only: the print page prints
 * nothing but the sheets. Graders open the page with their phone's camera, and the teacher can
 * enlarge the code to show the room.
 */
export function ScanPageQr() {
  const [url, setUrl] = useState('');
  useEffect(() => {
    setUrl(`${window.location.origin}${scanPath}`);
  }, []);
  const qr = useMemo(() => (url ? linkQr(url) : null), [url]);
  const shown = url.replace(/^https?:\/\//, '') || scanPath;
  const label = `Mã QR mở trang ${shown}`;

  return (
    <Panel title="Mở trang chụp phiếu" icon={QrCode} description="Người chấm quét mã bằng camera điện thoại, đăng nhập rồi chụp các trang đã tô.">
      <div className="flex items-start gap-4">
        {qr ? (
          <QrImage qr={qr} label={label} className="h-28 w-28 shrink-0 rounded-md ring-1 ring-slate-200 sm:h-32 sm:w-32" />
        ) : (
          <div className="h-28 w-28 shrink-0 rounded-md bg-slate-100 sm:h-32 sm:w-32" />
        )}
        <div className="min-w-0 space-y-3 text-sm text-slate-600">
          <p>
            Chiếu mã này trong phòng, hoặc gửi đường dẫn:{' '}
            <Link href={scanPath} target="_blank" rel="noopener noreferrer" className="break-all font-medium text-blue-700 underline underline-offset-2 hover:text-blue-800">
              {shown}
            </Link>
          </p>
          <Dialog>
            <DialogTrigger asChild>
              <Button variant="outline" size="sm" disabled={!qr}>
                <Maximize2 /> Phóng to để chiếu
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-[min(92vw,40rem)] justify-items-center gap-4 sm:p-8">
              <DialogTitle className="text-center text-2xl">Chụp phiếu chấm</DialogTitle>
              <DialogDescription className="text-center text-base">
                Mở camera điện thoại, quét mã này rồi đăng nhập bằng tài khoản người chấm.
              </DialogDescription>
              {qr && <QrImage qr={qr} label={label} className="w-full max-w-[min(56vh,30rem)]" />}
              <p className="break-all text-center text-xl font-semibold text-slate-900">{shown}</p>
            </DialogContent>
          </Dialog>
        </div>
      </div>
    </Panel>
  );
}
