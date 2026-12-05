'use client';

import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { X, Check, Info, AlertTriangle } from 'lucide-react';
import { cn } from '@/lib/utils';

export default function FeedbackModal({ isOpen, onClose, type = 'error', title, message }) {

    const config = {
        error: {
            icon: X,
            bandColor: 'bg-red-50',
            iconColor: 'bg-red-500 text-white shadow-red-500/30',
            buttonVariant: 'destructive',
            defaultTitle: 'Lỗi'
        },
        success: {
            icon: Check,
            bandColor: 'bg-emerald-50',
            iconColor: 'bg-emerald-500 text-white shadow-emerald-500/30',
            buttonVariant: 'default',
            defaultTitle: 'Thành công'
        },
        warning: {
            icon: AlertTriangle,
            bandColor: 'bg-amber-50',
            iconColor: 'bg-amber-500 text-white shadow-amber-500/30',
            buttonVariant: 'default',
            defaultTitle: 'Cảnh báo'
        },
        info: {
            icon: Info,
            bandColor: 'bg-blue-50',
            iconColor: 'bg-blue-600 text-white shadow-blue-500/30',
            buttonVariant: 'default',
            defaultTitle: 'Thông báo'
        }
    };

    const style = config[type] || config.error;
    const Icon = style.icon;

    return (
        <Dialog open={isOpen} onOpenChange={onClose}>
            <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-[400px]">
                {/* The icon only: the /characters/feedback_*.png pictures it tried first were never
                    added, so every opening asked for a missing file before falling back to it. */}
                <div className={cn('flex h-28 items-center justify-center', style.bandColor)}>
                    <div className={cn('flex h-16 w-16 items-center justify-center rounded-full shadow-lg', style.iconColor)}>
                        <Icon className="h-8 w-8" strokeWidth={2.5} aria-hidden="true" />
                    </div>
                </div>

                <div className="p-6 text-center">
                    <DialogTitle className="text-xl font-semibold text-slate-900">
                        {title || style.defaultTitle}
                    </DialogTitle>
                    <DialogDescription className="mt-2 text-sm leading-relaxed text-slate-600">
                        {message}
                    </DialogDescription>

                    <Button
                        variant={style.buttonVariant}
                        onClick={onClose}
                        className="mt-6 w-full"
                    >
                        Đóng
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}
