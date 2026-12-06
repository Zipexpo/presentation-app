'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import { rubricTable, notches, readScore, storedFor, formatScore } from '@/lib/rubricScoring'
import { sanitizeHtml } from '@/lib/sanitizeHtml'

// Scoring a rubric on the live page: pick a level, then optionally a notch inside it
// (see src/lib/rubricScoring.js). The classic grid is used only where every level gets a
// readable column, so it never scrolls sideways; anywhere narrower (phones, or beside an open
// material) each criterion is a card showing one level's description at a time.
// Text stays in English like the rest of the live page; another page can pass its own words.

const same = (a, b) => Math.abs(a - b) < 1e-9

// The words on screen, as the live page shows them. `text` replaces any of them.
const WORDS = {
    notScored: 'Not scored',
    rubric: 'Rubric',
    scored: (n, total) => `${n} / ${total} scored`,
    criteria: 'Criteria',
    points: 'pts',
    fineTune: 'Fine-tune',
    fineTuneWithin: (level) => `Fine-tune within ${level}`,
    scoreFor: (criterion) => `Score for ${criterion}`,
    levelFor: (criterion) => `Level for ${criterion}`,
    tapLevel: 'Tap a level to see what it means.',
    compare: 'Compare all levels',
    hideCompare: 'Hide all levels',
    nextCriterion: 'Next criterion',
}

// Narrowest readable grid columns, in px: the criteria, and each level.
const CRITERIA_MIN = 170
const LEVEL_MIN = 150

// The level names stay in view below the page's sticky header while the grid scrolls.
const headCell = 'sticky z-10 bg-slate-50 py-3 align-top shadow-[inset_0_-1px_0_#e2e8f0]'
const stickyTop = { top: 'var(--live-top, 0px)' }

function rangeLabel(band) {
    if (!band) return ''
    return same(band.lo, band.hi) ? formatScore(band.hi) : `${formatScore(band.lo)}–${formatScore(band.hi)}`
}

// Level buttons on a card: one row while the names fit, otherwise rows of three or two,
// so a name like "Ineffective" is not cut short.
function levelColumns(levels, width) {
    const n = Math.max(levels.length, 1)
    const longest = Math.max(0, ...levels.map((level) => String(level.label ?? '').length))
    // About how many characters of a bold label fit in one button, by buttons per row: what fits
    // on a phone, or more on a wider card (about 8px a character, after the paddings and gaps).
    const inner = width - 60
    const fits = (cols) => longest <= Math.max(
        { 1: 40, 2: 18, 3: 11, 4: 8, 5: 5 }[cols] ?? 0,
        Math.floor(((inner - (cols - 1) * 6) / cols - 8) / 8),
    )
    if (n <= 5 && fits(n)) return n
    if (n > 4 && fits(3)) return 3
    return 2
}

// Where a criterion stands: scored (with its level, on cards), not scored yet, or found empty by a send.
function Status({ now, missing, level, t }) {
    if (now) {
        return (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-700 ring-1 ring-emerald-200">
                <Check className="h-3 w-3" aria-hidden="true" />
                {level ? `${level} · ` : ''}{formatScore(now.value)}
            </span>
        )
    }
    return (
        <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${missing ? 'bg-red-50 text-red-700 ring-red-200' : 'bg-amber-50 text-amber-800 ring-amber-200'}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${missing ? 'bg-red-500' : 'bg-amber-400'}`} aria-hidden="true" />
            {t.notScored}
        </span>
    )
}

export default function RubricMatrix({ item, scores, onScore, showMissing = false, reveal = null, className = '', style, text }) {
    const t = useMemo(() => ({ ...WORDS, ...text }), [text])
    const table = useMemo(() => rubricTable(item), [item])
    const html = useMemo(() => table.rows.map((row) => row.cells.map((cell) => sanitizeHtml(cell.html))), [table])
    const rowEls = useRef([]) // each criterion's row or card, in whichever layout is shown

    const isScored = (rIdx) => typeof scores[table.rows[rIdx].key] === 'number'
    const firstUnscored = () => table.rows.findIndex((row, i) => !isScored(i))

    // The level each criterion was scored in: settles levels that share a score.
    const [picked, setPicked] = useState({})
    // Cards: the open criterion, and the card listing every level's description.
    const [open, setOpen] = useState(() => Math.max(0, firstUnscored()))
    const [compare, setCompare] = useState(-1)
    // The criterion just brought into view, highlighted for a moment.
    const [flash, setFlash] = useState(-1)

    // This card's own width picks the layout.
    const [width, setWidth] = useState(0)
    const observer = useRef(null)
    const measure = useCallback((el) => {
        observer.current?.disconnect()
        observer.current = null
        if (!el) return
        const update = () => setWidth(el.clientWidth)
        update()
        if (typeof ResizeObserver !== 'undefined') {
            observer.current = new ResizeObserver(update)
            observer.current.observe(el)
        }
    }, [])
    const need = CRITERIA_MIN + table.levels.length * LEVEL_MIN
    // Some slack before going back to cards: the grid's height can add or remove the page's
    // scrollbar, which changes this width by about 17px, and the two layouts would then alternate.
    const gridRef = useRef(false)
    if (width >= need) gridRef.current = true
    else if (width < need - 24) gridRef.current = false
    const grid = width > 0 && gridRef.current
    const criteriaWidth = Math.min(260, Math.max(CRITERIA_MIN, Math.round(width * 0.22)))
    const columns = useMemo(() => levelColumns(table.levels, width), [table, width])

    // After a send with criteria left unscored, open the first of them.
    useEffect(() => {
        if (showMissing) {
            const first = table.rows.findIndex((row) => typeof scores[row.key] !== 'number')
            if (first >= 0) setOpen(first)
        }
        // Only when the warning appears, not on every score change.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [showMissing])

    // "Next unscored", or a send with criteria left: open the criterion, bring it into view and
    // highlight it for a moment.
    useEffect(() => {
        if (!reveal) return
        const rIdx = table.rows.findIndex((row) => row.key === reveal.key)
        if (rIdx < 0) return
        setOpen(rIdx)
        setFlash(rIdx)
        // Once the card has opened (and the one open before has closed).
        const scroll = setTimeout(() => rowEls.current[rIdx]?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 60)
        const fade = setTimeout(() => setFlash(-1), 1600)
        return () => {
            clearTimeout(scroll)
            clearTimeout(fade)
        }
        // Only when asked again, not on every score change.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [reveal])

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

    const scoredCount = table.rows.filter((row, i) => isScored(i)).length
    const allScored = scoredCount === table.rows.length

    return (
        <div ref={measure} className={`glass-card overflow-clip border border-white/60 shadow-sm animate-in slide-in-from-bottom-2 duration-500 ${className}`} style={style}>
            <div className="flex items-center gap-3 border-b border-slate-200/60 bg-white/50 px-4 py-3 md:px-6">
                {table.title
                    ? <h3 className="min-w-0 flex-1 text-lg font-bold text-slate-800">{table.title}</h3>
                    : <h3 className="min-w-0 flex-1 text-xs font-bold uppercase tracking-wider text-slate-500">{t.rubric}</h3>}
                <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ring-1 ${allScored ? 'bg-emerald-50 text-emerald-700 ring-emerald-200' : 'bg-amber-50 text-amber-800 ring-amber-200'}`}>
                    {t.scored(scoredCount, table.rows.length)}
                </span>
            </div>

            {width > 0 && (grid ? (
                // Wide enough: the classic grid, with the notches inside the chosen cell
                <table className="w-full table-fixed text-left text-sm">
                    <colgroup>
                        <col style={{ width: criteriaWidth }} />
                        {table.levels.map((level, i) => <col key={i} />)}
                    </colgroup>
                    <thead className="text-xs text-slate-500">
                        <tr>
                            <th scope="col" className={`${headCell} px-4 font-bold uppercase`} style={stickyTop}>{t.criteria}</th>
                            {table.levels.map((level, i) => (
                                <th key={i} scope="col" className={`${headCell} px-2 text-center`} style={stickyTop}>
                                    <span className="block break-words text-sm font-extrabold uppercase tracking-tight text-slate-800">{level.label}</span>
                                    <span className="mt-0.5 block font-mono text-[11px] font-normal text-slate-500">{rangeLabel(table.rows[0].bands[i])} {t.points}</span>
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                        {table.rows.map((row, rIdx) => {
                            const now = current(rIdx)
                            const missing = showMissing && !now
                            return (
                                <tr
                                    key={rIdx}
                                    ref={(el) => { rowEls.current[rIdx] = el }}
                                    data-unscored={missing || undefined}
                                    className={`transition-colors duration-500 ${flash === rIdx ? 'bg-amber-100/70' : missing ? 'bg-red-50/70' : rIdx % 2 === 0 ? 'bg-white/40' : 'bg-transparent'}`}
                                >
                                    {/* A stripe down the criterion: green once scored, amber until then, red when a send found it empty */}
                                    <td className={`px-4 py-4 align-top ${now ? 'shadow-[inset_4px_0_0_#10b981]' : missing ? 'shadow-[inset_4px_0_0_#ef4444]' : 'shadow-[inset_4px_0_0_#fbbf24]'}`}>
                                        <div className="break-words font-bold text-slate-800">{row.text}</div>
                                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                            <Status now={now} missing={missing} t={t} />
                                            {row.weight !== 1 && <span className="text-xs font-semibold text-slate-400">×{formatScore(row.weight)}</span>}
                                        </div>
                                    </td>
                                    {row.cells.map((cell, cIdx) => {
                                        const on = now?.level === cIdx
                                        const values = on ? notches(row.bands[cIdx], table.step) : []
                                        return (
                                            // h-px lets the cell's box fill the row, so a row's cells line up
                                            <td key={cIdx} className="h-px p-1.5 align-top">
                                                <div className={`relative flex h-full min-h-[112px] flex-col rounded-lg border transition-all duration-200 ${on
                                                    ? 'bg-blue-600 text-white border-blue-600 shadow-md ring-2 ring-blue-200'
                                                    : 'bg-white border-slate-200 text-slate-600 hover:border-blue-300 hover:bg-blue-50/40'}`}>
                                                    {on && <Check className="pointer-events-none absolute right-2 top-2 h-4 w-4 text-white" aria-hidden="true" />}
                                                    <button type="button" onClick={() => pick(rIdx, cIdx)} aria-pressed={on} className="flex-1 p-3 pr-6 text-left leading-relaxed">
                                                        <div
                                                            className={`prose prose-sm max-w-none break-words text-sm ${on ? 'prose-invert text-white' : 'text-slate-600'}`}
                                                            dangerouslySetInnerHTML={{ __html: html[rIdx][cIdx] }}
                                                        />
                                                    </button>
                                                    {values.length > 1 && (
                                                        <div className="border-t border-white/25 px-2.5 pb-2.5 pt-2">
                                                            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-blue-100">{t.fineTune}</p>
                                                            <div className="flex flex-wrap gap-1" role="group" aria-label={t.scoreFor(row.text)}>
                                                                {values.map((v) => (
                                                                    <button
                                                                        key={v}
                                                                        type="button"
                                                                        onClick={() => pick(rIdx, cIdx, v)}
                                                                        aria-pressed={same(v, now.value)}
                                                                        className={`h-8 min-w-[2.75rem] rounded-full px-2 text-sm font-bold transition-colors ${same(v, now.value) ? 'bg-white text-blue-700 shadow-sm' : 'bg-blue-500/70 text-white hover:bg-blue-500'}`}
                                                                    >
                                                                        {formatScore(v)}
                                                                    </button>
                                                                ))}
                                                            </div>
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
            ) : (
                // Narrower: one card per criterion, one level's description at a time
                <div className="space-y-3 p-3 bg-slate-50/50">
                    {table.rows.map((row, rIdx) => {
                        const now = current(rIdx)
                        const missing = showMissing && !now
                        const isOpen = open === rIdx
                        const values = now ? notches(row.bands[now.level], table.step) : []
                        const next = nextUnscored(rIdx)
                        return (
                            <div
                                key={rIdx}
                                ref={(el) => { rowEls.current[rIdx] = el }}
                                data-unscored={missing || undefined}
                                className={`scroll-mt-28 overflow-hidden rounded-xl border border-l-4 bg-white shadow-sm transition-shadow duration-500 ${now ? 'border-slate-200 border-l-emerald-500' : missing ? 'border-red-300 border-l-red-500' : 'border-slate-200 border-l-amber-400'} ${flash === rIdx ? 'ring-4 ring-amber-300' : missing ? 'ring-2 ring-red-100' : ''}`}
                            >
                                <button type="button" onClick={() => setOpen(isOpen ? -1 : rIdx)} aria-expanded={isOpen} className="flex w-full items-center gap-2 px-4 py-3 text-left">
                                    <span className="min-w-0 flex-1 text-sm font-bold leading-snug text-slate-800">{row.text}</span>
                                    {row.weight !== 1 && <span className="shrink-0 text-[11px] font-semibold text-slate-400">×{formatScore(row.weight)}</span>}
                                    <Status now={now} missing={missing} level={now ? table.levels[now.level]?.label : ''} t={t} />
                                    <ChevronDown aria-hidden="true" className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                                </button>

                                {isOpen && (
                                    <div className="space-y-3 border-t border-slate-100 px-4 pb-4 pt-3">
                                        <div
                                            role="group"
                                            aria-label={t.levelFor(row.text)}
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
                                                <span className="text-slate-500">{t.tapLevel}</span>
                                            )}
                                        </div>

                                        {values.length > 1 && (
                                            <div>
                                                <p className="mb-1.5 text-xs font-medium text-slate-500">{t.fineTuneWithin(table.levels[now.level]?.label)}</p>
                                                <div className="flex flex-wrap gap-1.5" role="group" aria-label={t.scoreFor(row.text)}>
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
                                                {compare === rIdx ? t.hideCompare : t.compare}
                                            </button>
                                            {next >= 0 && (
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setOpen(next)
                                                        // Closing this card moves the page; bring the next one to the top.
                                                        requestAnimationFrame(() => rowEls.current[next]?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
                                                    }}
                                                    className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white"
                                                >
                                                    {t.nextCriterion}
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
            ))}
        </div>
    )
}
