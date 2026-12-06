'use client'

import { useEffect, useState } from 'react'
import { ExternalLink, Loader2, Maximize2, Minimize2, X } from 'lucide-react'
import { getEmbedUrl } from '@/lib/utils'

// A project's material, open beside the grading form on wide screens (phones keep the small
// viewer inside the Materials card). "Full screen" only moves this same element over the page,
// so the embedded page is not reloaded: a deck stays on the slide the grader was reading.
// Text stays in English like the rest of the live page.

const button = 'inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-xs font-semibold text-white/80 transition-colors hover:bg-white/10 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400'

export default function MaterialViewer({ material, materials, onPick, onClose }) {
    const [expanded, setExpanded] = useState(false)
    const [loaded, setLoaded] = useState(null) // the url whose page has finished loading

    const url = material.url
    const index = Math.max(0, materials.findIndex((m) => m.url === url))
    const Icon = material.icon

    // Full screen: Esc leaves it (keys pressed inside the embedded page never reach this one)
    // and the page underneath stops scrolling.
    useEffect(() => {
        if (!expanded) return
        const onKey = (e) => { if (e.key === 'Escape') setExpanded(false) }
        const root = document.documentElement
        const overflow = root.style.overflow
        root.style.overflow = 'hidden'
        window.addEventListener('keydown', onKey)
        return () => {
            window.removeEventListener('keydown', onKey)
            root.style.overflow = overflow
        }
    }, [expanded])

    return (
        <aside
            role={expanded ? 'dialog' : 'region'}
            aria-modal={expanded || undefined}
            aria-label={`Material: ${material.label || 'Resource'}`}
            className={expanded
                ? 'fixed inset-0 z-50 flex flex-col bg-slate-950'
                : 'fixed bottom-0 left-0 z-10 flex w-[50vw] flex-col border-r border-slate-800 bg-slate-900 shadow-2xl'}
            style={expanded ? undefined : { top: 'var(--live-top, 0px)' }}
        >
            <div className="flex items-center gap-2 border-b border-white/10 px-3 py-2 text-white">
                {Icon && <Icon className="h-4 w-4 shrink-0 text-white/60" aria-hidden="true" />}
                <div className="min-w-0 flex-1">
                    {materials.length > 1 ? (
                        <select
                            aria-label="Material"
                            value={index}
                            onChange={(e) => onPick(materials[Number(e.target.value)].url)}
                            className="w-full max-w-sm rounded-md border border-white/15 bg-slate-800 px-2 py-1 text-sm font-semibold text-white focus:outline-none focus:ring-2 focus:ring-blue-400"
                        >
                            {materials.map((m, i) => (
                                <option key={i} value={i}>{m.label || 'Resource'}</option>
                            ))}
                        </select>
                    ) : (
                        <span className="block truncate text-sm font-semibold">{material.label || 'Resource'}</span>
                    )}
                </div>
                <div className="flex shrink-0 items-center gap-0.5">
                    <button
                        type="button"
                        onClick={() => setExpanded(!expanded)}
                        title={expanded ? 'Exit full screen (Esc)' : 'Full screen'}
                        className={button}
                    >
                        {expanded ? <Minimize2 className="h-4 w-4" aria-hidden="true" /> : <Maximize2 className="h-4 w-4" aria-hidden="true" />}
                        <span>{expanded ? 'Exit full screen' : 'Full screen'}</span>
                    </button>
                    <a href={url} target="_blank" rel="noopener noreferrer" title="Open in new tab" aria-label="Open in new tab" className={button}>
                        <ExternalLink className="h-4 w-4" aria-hidden="true" />
                    </a>
                    <button type="button" onClick={onClose} title="Close" aria-label="Close material" className={button}>
                        <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                </div>
            </div>

            <div className="relative min-h-0 flex-1">
                {loaded !== url && (
                    <div className="absolute inset-0 flex items-center justify-center text-white/50">
                        <Loader2 className="h-6 w-6 animate-spin" aria-label="Loading" />
                    </div>
                )}
                <iframe
                    key={url}
                    src={getEmbedUrl(url, material.type)}
                    onLoad={() => setLoaded(url)}
                    className="relative h-full w-full border-0"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                    referrerPolicy="no-referrer"
                    title={material.label || 'Resource Viewer'}
                />
            </div>
        </aside>
    )
}
