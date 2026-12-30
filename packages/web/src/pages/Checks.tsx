import { useMemo, useState } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { checkModel, checkRepository, ruleName, type Issue } from '@pd/core'
import { plural, useTopics, useWs } from '../lib/hooks.ts'
import { usePrefs } from '../lib/prefs.ts'
import { link } from '../lib/route.ts'
import { IssueList, SeverityIcon } from '../panels/Issues.tsx'
import { profileFor } from '../shell/Designer.tsx'
import { Empty } from '../ui/ui.tsx'

/** Checks of the whole database, sorted by rule. */
export function Checks() {
  const ws = useWs(), { locale } = usePrefs(), v = useTopics(['kind:model', 'kind:obj', 'kind:occ', 'kind:cxo', 'kind:cxn', 'kind:config']), [open, setOpen] = useState(''), [sev, setSev] = useState<Issue['severity'] | ''>('')
  const all = useMemo(() => { const o = { locale, profile: profileFor(ws) }; return [...checkRepository(ws.repo, o), ...ws.repo.ofKind('model').filter(m => m.type !== 'matrix').flatMap(m => checkModel(ws.repo, m.id, o))] }, [v, locale])
  const by = new Map<string, Issue[]>(); for (const i of all) if (!sev || i.severity === sev) by.set(i.rule, [...(by.get(i.rule) ?? []), i])
  const n = (s: Issue['severity']) => all.filter(i => i.severity === s).length, rank = { error: 0, warning: 1, info: 2 }
  return (
    <section className="page-main">
      <header className="page-head"><h1>Checks</h1><div className="segmented" role="group" aria-label="Severity">{([['', `All ${all.length}`], ['error', `Errors ${n('error')}`], ['warning', `Warnings ${n('warning')}`], ['info', `Hints ${n('info')}`]] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={sev === k} className={sev === k ? 'on' : ''} onClick={() => setSev(k)}>{l}</button>)}</div><span className="grow" /><a className="link" {...link(`/d/${ws.id}/settings/checks`)}>Choose rules</a></header>
      <div className="page-scroll">
        {!all.length && <Empty title="No problems found">All models follow the active rules.</Empty>}
        {[...by].sort((a, b) => rank[a[1][0]!.severity] - rank[b[1][0]!.severity] || b[1].length - a[1].length).map(([rule, l]) => <section key={rule} className="rule-group"><button type="button" className="rule-head" aria-expanded={open === rule} onClick={() => setOpen(open === rule ? '' : rule)}>{open === rule ? <ChevronDown size={15} /> : <ChevronRight size={15} />}<SeverityIcon s={l[0]!.severity} /><strong>{ruleName(ws.repo, rule)}</strong><span className="muted">{plural(l.length, 'case')}</span></button>{open === rule && <IssueList issues={l} showModel />}</section>)}
      </div>
    </section>
  )
}
