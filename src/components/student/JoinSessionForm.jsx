'use client';
import { useState } from 'react';
import { LogIn } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Panel } from '@/components/app/Panel';

export function JoinSessionForm({ onJoin }) {
    const [code, setCode] = useState('');
    const [name, setName] = useState('');

    const handleSubmit = (e) => {
        e.preventDefault();
        if (code && name) {
            // Simulate join
            onJoin({ id: '1', name: 'Phiên thử nghiệm', code }, { name });
        }
    };

    return (
        <Panel
            className="max-w-md"
            icon={LogIn}
            title="Tham gia phiên thuyết trình"
            description="Nhập mã phiên và tên của bạn."
        >
            <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-1.5">
                    <Label htmlFor="code">Mã phiên</Label>
                    <Input
                        id="code"
                        value={code}
                        onChange={(e) => setCode(e.target.value)}
                        placeholder="Nhập mã gồm 4 chữ số"
                        required
                    />
                </div>
                <div className="space-y-1.5">
                    <Label htmlFor="name">Tên của bạn</Label>
                    <Input
                        id="name"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Nguyễn Văn A"
                        required
                    />
                </div>
                <Button type="submit" className="w-full">Tham gia</Button>
            </form>
        </Panel>
    );
}
