'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { rubricTable, notches, readScore, storedFor, formatScore } from '@/lib/rubricScoring'
import { sanitizeHtml } from '@/lib/sanitizeHtml'

// Scoring a rubric on the live page: pick a level, then optionally a notch inside it
// (see src/lib/rubricScoring.js). Phones get one card per criterion; wider screens keep the
// classic grid. Text stays in English like the rest of the live page.

const same = (a, b) => Math.abs(a - b) < 1e-9

function rangeLabel(band) {
    if (!band) return ''
    return same(band.lo, band.hi) ? formatScore(band.hi) : `${formatScore(band.lo)}–${formatScore(band.hi)}`
}

// Level buttons on a phone: one row while the names fit, otherwise rows of three or two,
// so a name like "Ineffective" is not cut short.
function levelColumns(levels) {
    const n = Math.max(levels.length, 1)
    const longest = Math.max(0, ...levels.map((level) => String(level.label ?? '').length))
    // About how many characters of a bold label fit in one button, by buttons per row.
    const fits = (cols) => longest <= ({ 1: 40, 2: 18, 3: 11, 4: 8, 5: 5 }[cols] ?? 0)
    if (n <= 5 && fits(n)) return n
    if (n > 4 && fits(3)) return 3
    return 2
}

export default function RubricMatrix({ item, scores, onScore, showMissing = false, className = '', style }) {
    const table = useMemo(() => rubricTable(item), [item])
    const html = useMemo(() => table.rows.map((row) => row.cells.map((cell) => sanitizeHtml(cell.html))), [table])
    const columns = useMemo(() => levelColumns(table.levels), [table])
    const cards = useRef([])

    const isScored = (rIdx) => typeof scores[table.rows[rIdx].key] === 'number'
    const firstUnscored = () => table.rows.findIndex((row, i) => !isScored(i))

    // The level each criterion was scored in: settles levels that share a score.
    const [picked, setPicked] = useState({})
    // Phone layout: the open criterion card, and the card listing every level's description.
    const [open, setOpen] = useState(() => Math.max(0, firstUnscored()))
    const [compare, setCompare] = useState(-1)

    // After a send with criteria left unscored, open the first of them.
    useEffect(() => {
        if (showMissing) {
            const first = table.rows.findIndex((row) => typeof scores[row.key] !== 'number')
            if (first >= 0) setOpen(first)
        }
        // Only when the warning appears, not on every score change.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [showMissing])

    const current = (rIdx) => readScore(table.rows[rIdx], scores[table.rows[rIdx].key], picked[rIdx])

    const pick = (rIdx, level, value) => {
        const row = table.rows[rIdx]
        setPicked((p) => ({ ...p, [rIdx]: level }))
        onScore(row.key, storedFor(row, level, value ?? row.cells[level].top))
    }

    const nextUnscored = (rIdx) => {
        const after = table.rows.findIndex((row, i) => i > rIdx && !isScored(i))
        return after >= 0 ? after : table.rows.findIndex((row, i) => i !== rIdx && !isScored(i))
    }

    if (!table.rows.length) return null

    return (
        <div className={`glass-card overflow-hidden border border-white/60 shadow-sm animate-in slide-in-from-bottom-2 duration-500 ${className}`} style={style}>
            {table.title && (
                <div className="px-6 py-4 border-b border-slate-200/60 bg-white/50">
                    <h3 className="font-bold text-lg text-slate-800">{table.title}</h3>
                </div>
            )}

            {/* Wide screens: the classic grid, with the notches inside the chosen cell */}
            <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-sm text-left">
                    <thead className="text-xs text-slate-500 bg-slate-50/80 border-b border-slate-200">
                        <tr>
                            <th className="px-4 py-3 font-bold uppercase w-1/4 min-w-[150px] bg-slate-50/80 sticky left-0 z-10 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.1)]">Criteria</th>
                            {table.levels.map((level, i) => (
                                <th key={i} className="px-4 py-3 text-center min-w-[180px] align-top bg-slate-50/80">
                                    <div className="flex flex-col gap-0.5 items-center">
                                        <span className="text-xs md:text-sm font-extrabold text-slate-800 uppercase tracking-tight">{level.label}</span>
                                        <span className="text-[11px] text-slate-500 font-mono">{rangeLabel(table.rows[0].bands[i])} pts</span>
                                    </div>
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                        {table.rows.map((row, rIdx) => {
                            const now = current(rIdx)
                            const missing = showMissing && !now
                            return (
                                <tr key={rIdx} data-unscored={missing || undefined} className={`transition-colors ${missing ? 'bg-red-50/70' : rIdx % 2 === 0 ? 'bg-white/40' : 'bg-transparent'}`}>
                                    <td className="px-4 py-4 align-top sticky left-0 bg-white/95 backdrop-blur-sm shadow-[2px_0_5px_-2px_rgba(0,0,0,0.1)] z-10">
                                        <div className="font-bold text-slate-700">{row.text}</div>
                                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
                                            {row.weight !== 1 && <span className="font-semibold text-slate-400">×{formatScore(row.weight)}</span>}
                                            {now
                                                ? <span className="rounded-full bg-blue-50 px-2 py-0.5 font-bold text-blue-700 ring-1 ring-blue-100">{formatScore(now.value)}</span>
                                                : <span className={missing ? 'font-semibold text-red-600' : 'text-slate-400'}>Not scored</span>}
                                        </div>
                                    </td>
                                    {row.cells.map((cell, cIdx) => {
                                        const on = now?.level === cIdx
                                        const values = on ? notches(row.bands[cIdx], table.step) : []
                                        return (
                                            <td key={cIdx} className="p-2 align-top">
                                                <div className={`flex h-full min-h-[120px] flex-col rounded-lg border transition-all duration-200 ${on
                                                    ? 'bg-blue-600 text-white border-blue-600 shadow-md ring-2 ring-blue-200'
                                                    : 'bg-white border-slate-200 text-slate-600 hover:border-blue-300 hover:bg-blue-50/30'}`}>
                                                    <button type="button" onClick={() => pick(rIdx, cIdx)} aria-pressed={on} className="flex-1 p-4 text-left leading-relaxed">
                                                        <div
                                                            className={`text-sm prose prose-sm max-w-none ${on ? 'prose-invert text-white' : 'text-slate-600'}`}
                                                            dangerouslySetInnerHTML={{ __html: html[rIdx][cIdx] }}
                                                        />
                                                    </button>
                                                    {values.length > 1 && (
                                                        <div className="flex flex-wrap gap-1 border-t border-white/25 px-3 pb-3 pt-2" role="group" aria-label={`Score for ${row.text}`}>
                                                            {values.map((v) => (
                                                                <button
                                                                    key={v}
                                                                    type="button"
                                                                    onClick={() => pick(rIdx, cIdx, v)}
                                                                    aria-pressed={same(v, now.value)}
                                                                    className={`h-7 min-w-[2.5rem] rounded-full px-2 text-xs font-bold transition-colors ${same(v, now.value) ? 'bg-white text-blue-700' : 'bg-blue-500/70 text-white hover:bg-blue-500'}`}
                                                                >
                                                                    {formatScore(v)}
                                                                </button>
                                                            ))}
                                                        </div>
                                                    )}
                                                </div>
                                            </td>
                                        )
                                    })}
                                </tr>
                            )
                        })}
                    </tbody>
                </table>
            </div>

            {/* Phones: one card per criterion, one level's description at a time */}
            <div className="md:hidden space-y-3 p-3 bg-slate-50/50">
                {table.rows.map((row, rIdx) => {
                    const now = current(rIdx)
                    const missing = showMissing && !now
                    const isOpen = open === rIdx
                    const values = now ? notches(row.bands[now.level], table.step) : []
                    const next = nextUnscored(rIdx)
                    return (
                        <div
                            key={rIdx}
                            ref={(el) => { cards.current[rIdx] = el }}
                            data-unscored={missing || undefined}
                            className={`scroll-mt-28 overflow-hidden rounded-xl border bg-white shadow-sm ${missing ? 'border-red-300 ring-2 ring-red-100' : 'border-slate-200'}`}
                        >
                            <button type="button" onClick={() => setOpen(isOpen ? -1 : rIdx)} aria-expanded={isOpen} className="flex w-full items-center gap-2 px-4 py-3 text-left">
                                <span className="min-w-0 flex-1 text-sm font-bold leading-snug text-slate-800">{row.text}</span>
                                {row.weight !== 1 && <span className="shrink-0 text-[11px] font-semibold text-slate-400">×{formatScore(row.weight)}</span>}
                                {now
                                    ? <span className="shrink-0 rounded-full bg-blue-50 px-2 py-0.5 text-xs font-bold text-blue-700 ring-1 ring-blue-100">{table.levels[now.level]?.label} · {formatScore(now.value)}</span>
                                    : <span className={`shrink-0 text-xs ${missing ? 'font-semibold text-red-600' : 'text-slate-400'}`}>Not scored</span>}
                                <ChevronDown aria-hidden="true" className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                            </button>

                            {isOpen && (
                                <div className="space-y-3 border-t border-slate-100 px-4 pb-4 pt-3">
                                    <div
                                        role="group"
                                        aria-label={`Level for ${row.text}`}
                                        className="grid gap-1.5"
                                        style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
                                    >
                                        {table.levels.map((level, cIdx) => {
                                            const on = now?.level === cIdx
                                            return (
                                                <button
                                                    key={cIdx}
                                                    type="button"
                                                    onClick={() => pick(rIdx, cIdx)}
                                                    aria-pressed={on}
                                                    className={`rounded-lg border px-1 py-2 text-center leading-tight transition-colors ${on ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-200 bg-white text-slate-700 active:bg-slate-100'}`}
                                                >
                                                    <span className="block break-words text-xs font-bold">{level.label}</span>
                                                    <span className={`block text-[11px] ${on ? 'text-blue-100' : 'text-slate-500'}`}>{rangeLabel(row.bands[cIdx])}</span>
                                                </button>
                                            )
                                        })}
                                    </div>

                                    <div className="rounded-lg bg-slate-50 px-3 py-2 text-sm leading-relaxed text-slate-700">
                                        {now ? (
                                            <>
                                                <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">{table.levels[now.level]?.label}</p>
                                                <div className="prose prose-sm max-w-none text-slate-700" dangerouslySetInnerHTML={{ __html: html[rIdx][now.level] }} />
                                            </>
                                        ) : (
                                            <span className="text-slate-500">Tap a level to see what it means.</span>
                                        )}
                                    </div>

                                    {values.length > 1 && (
                                        <div>
                                            <p className="mb-1.5 text-xs font-medium text-slate-500">Fine-tune within {table.levels[now.level]?.label}</p>
                                            <div className="flex flex-wrap gap-1.5" role="group" aria-label={`Score for ${row.text}`}>
                                                {values.map((v) => (
                                                    <button
                                                        key={v}
                                                        type="button"
                                                        onClick={() => pick(rIdx, now.level, v)}
                                                        aria-pressed={same(v, now.value)}
                                                        className={`h-9 min-w-[3rem] rounded-full border px-3 text-sm font-bold transition-colors ${same(v, now.value) ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-200 bg-white text-slate-700 active:bg-slate-100'}`}
                                                    >
                                                        {formatScore(v)}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                    )}

                                    <div className="flex items-center justify-between gap-2 pt-1">
                                        <button type="button" onClick={() => setCompare(compare === rIdx ? -1 : rIdx)} className="text-xs font-semibold text-blue-600">
                                            {compare === rIdx ? 'Hide all levels' : 'Compare all levels'}
                                        </button>
                                        {next >= 0 && (
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setOpen(next)
                                                    // Closing this card moves the page; bring the next one to the top.
                                                    requestAnimationFrame(() => cards.current[next]?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
                                                }}
                                                className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white"
                                            >
                                                Next criterion
                                            </button>
                                        )}
                                    </div>

                                    {compare === rIdx && (
                                        <ul className="divide-y divide-slate-100 overflow-hidden rounded-lg border border-slate-200">
                                            {table.levels.map((level, cIdx) => (
                                                <li key={cIdx}>
                                                    <button type="button" onClick={() => pick(rIdx, cIdx)} className={`w-full px-3 py-2 text-left text-sm ${now?.level === cIdx ? 'bg-blue-50/70' : 'bg-white'}`}>
                                                        <span className="flex items-baseline justify-between gap-2">
                                                            <span className="font-bold text-slate-800">{level.label}</span>
                                                            <span className="font-mono text-[11px] text-slate-500">{rangeLabel(row.bands[cIdx])}</span>
                                                        </span>
                                                        <span className="mt-0.5 block text-slate-600" dangerouslySetInnerHTML={{ __html: html[rIdx][cIdx] }} />
                                                    </button>
                                                </li>
                                            ))}
                                        </ul>
                                    )}
                                </div>
                            )}
                        </div>
                    )
                })}
            </div>
        </div>
    )
}
