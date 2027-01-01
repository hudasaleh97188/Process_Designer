import { ModelTrail } from './Guide.tsx'
import { savedIds } from '../lib/library.ts'
import { useEffect, useMemo, useState } from 'react'
import { ChevronDown, ChevronUp, CircleAlert, Columns2, FilePlus2, Info, ListOrdered, PanelLeft, PanelRight, Redo2, TriangleAlert, Undo2, Wand2, Workflow, X, Eye } from 'lucide-react'
import { checkModel, modelType, profileOf, type Id, type Issue } from '@pd/core'
import { alignItems } from '../canvas/menus.tsx'
import { Canvas } from '../canvas/Canvas.tsx'
import { arrange, canvas } from '../canvas/ops.ts'
import { Palette } from '../canvas/Palette.tsx'
import { closeTab, duplicate, label, openModel, startDraft } from '../lib/actions.ts'
import { ago, plural, useDebounced, useModel, useRepo, useTopics, useWs } from '../lib/hooks.ts'
import { ModelIcon } from '../lib/icons.tsx'
import { prefs, usePrefs } from '../lib/prefs.ts'
import { ui, useUi } from '../lib/ui.ts'
import type { Workspace } from '../lib/workspace.ts'
import { statusName } from '../inspector/Inspector.tsx'
import { IssueList } from '../panels/Issues.tsx'
import { MatrixEditor } from '../panels/MatrixEditor.tsx'
import { Simulation } from '../panels/Simulation.tsx'
import { StepTable } from '../panels/StepTable.tsx'
import { Button, Empty, IconButton, MenuButton, Segmented, Splitter, Tabs } from '../ui/ui.tsx'

type Mode = 'diagram' | 'steps' | 'split'
export const profileFor = (ws: Workspace) => { const s = ws.repo.configs('settings')[0]?.data as { profileId?: string } | undefined; return profileOf(ws.repo.as('config', s?.profileId)) }

export function Designer({ modelId }: { modelId: Id | undefined }) {
  const model = useModel(modelId)
  return <div className="designer"><ModelTabs />{!modelId ? <Overview /> : model ? <><ModelTrail model={model} /><Editor key={modelId} modelId={modelId} /></> : <Empty title="This model does not exist"><p>It may have been deleted, or you may not have access to it.</p></Empty>}</div>
}

function ModelTabs() {
  const ws = useWs(), { tabs, active } = useUi()
  useTopics(['kind:model'])
  const list = tabs.filter(t => ws.repo.has(t))
  if (!list.length) return null
  return (
    <div className="model-tabs" role="tablist" aria-label="Open models">
      {list.map(id => { const m = ws.repo.need('model', id); return (
        <div key={id} role="tab" tabIndex={0} aria-selected={id === active} className={id === active ? 'on' : ''} onClick={() => openModel(ws, id)} onAuxClick={e => { if (e.button === 1) closeTab(ws, id) }} onKeyDown={e => { if (e.key === 'Enter') openModel(ws, id) }} title={label(m)}>
          <ModelIcon type={m.type} size={14} /><span dir="auto">{label(m)}</span><button type="button" aria-label={`Close ${label(m)}`} onClick={e => { e.stopPropagation(); closeTab(ws, id) }}><X size={12} /></button>
        </div>) })}
    </div>
  )
}

function Editor({ modelId }: { modelId: Id }) {
  const ws = useWs(), model = useModel(modelId)!, p = usePrefs(), { panel, spotlight, diff } = useUi()
  const steps = ['epc', 'bpmn'].includes(modelType(model.type).family), matrix = model.type === 'matrix'
  const [mode, setMode] = useState<Mode>('diagram')
  useTopics(['~status'])
  const locked = ws.lockedBecause(modelId)
  const v = useTopics([`model:${modelId}`, modelId, 'kind:config']), settled = useDebounced(v, 350)
  const issues = useMemo<Issue[]>(() => (matrix ? [] : checkModel(ws.repo, modelId, { locale: p.locale, profile: profileFor(ws) })), [settled, modelId, p.locale])
  useEffect(() => { ui.set({ issues }) }, [issues])
  useEffect(() => () => { ui.set({ heat: undefined }) }, [modelId])
  return (
    <>
      <Toolbar modelId={modelId} mode={mode} setMode={setMode} steps={steps} />
      {spotlight && <div className="strip"><Eye size={14} />Only related objects are highlighted.<button className="link" onClick={() => ui.set({ spotlight: undefined })}>Show everything</button></div>}
      {diff?.modelId === modelId && <div className="strip"><span>{diff.title}</span><span className="legend"><i className="added" />Added<i className="changed" />Changed<i className="moved" />Moved</span><button className="link" onClick={() => ui.dialog('diff')}>{plural(diff.diff.changes.length + diff.diff.model.length, 'difference')}</button><span className="grow" /><button className="link" onClick={() => ui.set({ diff: undefined })}>Stop comparing</button></div>}
      <div className="editor-main">
        {matrix ? <MatrixEditor modelId={modelId} /> : <>
          {mode !== 'steps' && p.showPalette && !locked && <Palette modelId={modelId} />}
          {mode !== 'steps' && <Canvas modelId={modelId} />}
          {mode !== 'diagram' && steps && <div className={`steps-pane ${mode}`}><StepTable modelId={modelId} /></div>}
        </>}
      </div>
      {panel && !matrix && <>
        <Splitter vertical invert value={p.panel} onResize={h => prefs.set({ panel: Math.max(120, Math.min(innerHeight * 0.65, h)) })} />
        <section className="bottom" style={{ height: p.panel }} aria-label="Results">
          <div className="bottom-head"><Tabs value={panel === 'issues' ? 'issues' : 'simulation'} onChange={t => ui.set({ panel: t === 'issues' ? 'issues' : 'simulation' })} tabs={[{ id: 'issues', label: 'Checks', count: issues.length }, ...(steps ? [{ id: 'simulation' as const, label: 'Simulation' }] : [])]} /><span className="grow" /><IconButton label="Close" onClick={() => ui.set({ panel: undefined, heat: undefined })}><X size={14} /></IconButton></div>
          <div className="bottom-body">{panel === 'issues' ? <IssueList issues={issues} modelId={modelId} /> : <Simulation modelId={modelId} />}</div>
        </section>
      </>}
      <StatusBar modelId={modelId} issues={issues} matrix={matrix} />
    </>
  )
}

function Toolbar({ modelId, mode, setMode, steps }: { modelId: Id; mode: Mode; setMode: (m: Mode) => void; steps: boolean }) {
  const ws = useWs(), model = useModel(modelId)!, p = usePrefs()
  useTopics(['~undo', '~status'])
  const matrix = model.type === 'matrix', locked = ws.lockedBecause(modelId)
  const workflow = ws.desktop?.workflowBlocked ?? false
  const shared = !ws.desktop?.local
  const selection = useUi(s => s.selection)
  return (
    <div className="toolbar" role="toolbar" aria-label="Model">
      <IconButton label={p.showExplorer ? 'Hide explorer (Alt+1)' : 'Show explorer (Alt+1)'} active={p.showExplorer} onClick={() => prefs.set({ showExplorer: !p.showExplorer })}><PanelLeft size={16} /></IconButton><i className="bar-line" />
      <IconButton label={ws.undoLabel ? `Undo: ${ws.undoLabel} (Ctrl+Z)` : 'Nothing to undo'} disabled={!ws.undoLabel} onClick={() => ws.undo()}><Undo2 size={16} /></IconButton>
      <IconButton label={ws.redoLabel ? `Redo: ${ws.redoLabel} (Ctrl+Shift+Z)` : 'Nothing to redo'} disabled={!ws.redoLabel} onClick={() => ws.redo()}><Redo2 size={16} /></IconButton><i className="bar-line" />
      {steps && <><Segmented label="View" value={mode} onChange={setMode} options={[{ id: 'diagram', label: <><Workflow size={14} /><span>Diagram</span></> }, { id: 'steps', label: <><ListOrdered size={14} /><span>Steps</span></> }, { id: 'split', label: <Columns2 size={14} />, tip: 'Both' }]} /><i className="bar-line" /></>}
      {!matrix && <><MenuButton label="Arrange" className="btn ghost" disabled={!!locked} items={[{ label: selection.length > 1 ? 'Arrange selection' : 'Arrange model', keys: 'Ctrl+Shift+L', run: () => { void arrange(ws, modelId) } }, { label: 'Top to bottom', run: () => { void arrange(ws, modelId, 'DOWN') } }, { label: 'Left to right', run: () => { void arrange(ws, modelId, 'RIGHT') } }, 'line', { label: 'Align', disabled: selection.length < 2 && 'Select several symbols first', items: alignItems(ws) }, { label: 'Add or remove space', run: () => ui.set({ placing: { symbol: '', room: true } }) }]}><Wand2 size={16} /><span>Arrange</span><ChevronDown size={13} /></MenuButton>
        <MenuButton label="View options" className="btn ghost" items={[
          { label: 'Symbols', checked: p.showPalette, run: () => prefs.set({ showPalette: !p.showPalette }) }, { label: 'Grid', checked: p.showGrid, run: () => prefs.set({ showGrid: !p.showGrid }) }, { label: 'Overview map', checked: p.showMinimap, run: () => prefs.set({ showMinimap: !p.showMinimap }) }, 'line',
          { label: 'Fit to window', keys: 'Ctrl+0', run: () => canvas.current?.fit() }, { label: 'Actual size', run: () => canvas.current?.zoom(1) }, 'line',
          { label: 'Only the main flow', checked: false, run: () => { const mt = modelType(model.type); ui.set({ spotlight: new Set(ws.repo.occsIn(modelId).filter(o => mt.structural.includes(ws.repo.as('obj', o.defId)?.type ?? '')).map(o => o.id)) }) } }, { label: 'Show everything', run: () => ui.set({ spotlight: undefined }) }]}><Eye size={16} /><span>View</span><ChevronDown size={13} /></MenuButton></>}
      <MenuButton label="Model" className="btn ghost" items={() => [
        shared && model.status !== 'review' && model.status !== 'draft' && {
          label:'Start a new draft', disabled:workflow || !ws.access.can(model,'write'), run:()=>{void startDraft(ws,modelId)}
        },
        shared && { label: 'Save a version…', disabled:workflow, run: () => ui.dialog('version', { modelId }) },
        shared && { label: 'Ask for a review…', disabled:workflow || model.status !== 'draft', run: () => ui.dialog('review', { modelId }) },
        shared && { label: 'Publish to the portal…', disabled:workflow || model.status==='review' || (!ws.access.can(model, 'manage') && 'Only managers publish directly'), run: () => ui.dialog('publish', { modelId }) },
        'line',
        { label: 'Compare…', run: () => ui.dialog('compare', { a: modelId }) }, { label: 'Copy', items: [{ label: 'With the same objects', run: () => duplicate(ws, modelId, 'occurrence') }, { label: 'With new objects', run: () => duplicate(ws, modelId, 'definition') }, { label: 'As a variant', run: () => duplicate(ws, modelId, 'variant') }] },
        steps && modelType(model.type).family === 'epc' && { label: 'Convert to BPMN…', run: () => ui.dialog('convert', { modelId }) }, 'line',
        { label: 'Export…', run: () => ui.dialog('export', { modelIds: [modelId] }) }, { label: 'Print…', keys: 'Ctrl+P', disabled: matrix, run: () => ui.dialog('export', { modelIds: [modelId], print: true }) }]}><FilePlus2 size={16} /><span>Model</span><ChevronDown size={13} /></MenuButton>
      {!p.simple && steps && <Button kind="ghost" onClick={() => { prefs.set({ panel: Math.max(p.panel, 340) }); ui.set({ panel: 'simulation' }) }}>Simulate</Button>}
      <span className="grow" />
      {!p.showInspector && <>{locked && <span className="locked" data-tip={locked}>{locked}</span>}<span className={`status ${model.status}`}>{statusName(model.status)}</span></>}
      <IconButton label={p.showInspector ? 'Hide properties (Alt+2)' : 'Show properties (Alt+2)'} active={p.showInspector} onClick={() => prefs.set({ showInspector: !p.showInspector })}><PanelRight size={16} /></IconButton>
    </div>
  )
}

function StatusBar({ modelId, issues, matrix }: { modelId: Id; issues: Issue[]; matrix: boolean }) {
  const ws = useWs(), { panel, selection } = useUi(), n = (s: Issue['severity']) => issues.filter(i => i.severity === s).length
  const count = useRepo([`model:${modelId}`], () => ws.repo.occsIn(modelId).length, [modelId])
  return (
    <footer className="statusbar">
      {!matrix && <button type="button" aria-expanded={panel === 'issues'} onClick={() => ui.set({ panel: panel === 'issues' ? undefined : 'issues' })}>{issues.length ? <><span className="sev error"><CircleAlert size={13} />{n('error')}</span><span className="sev warning"><TriangleAlert size={13} />{n('warning')}</span><span className="sev info"><Info size={13} />{n('info')}</span></> : <span className="sev ok">No problems found</span>}{panel === 'issues' ? <ChevronDown size={13} /> : <ChevronUp size={13} />}</button>}
      <span className="grow" />{!matrix && <span>{selection.length > 0 ? `${selection.length} of ${count} selected` : plural(count, 'symbol')}</span>}
    </footer>
  )
}

/** First page of a database: where to begin or go on. */
function Overview() {
  const ws = useWs(), [all, setAll] = useState(false)
  const models = useRepo(['kind:model', 'kind:occ'], () => ws.repo.ofKind('model').filter(m => ws.desktop?.local || !m.masterId), [])
  const landscape = models.filter(m => m.type === 'vacd' && !ws.repo.assignmentsTo(m.id).length)
  const recent = [...models].sort((a, b) => b.createdAt - a.createdAt)
  const reviews = models.filter(m => m.status === 'review'), mine = ws.repo.ofKind('comment').filter(c => c.status === 'open' && !c.replyTo)
  const {simple} = usePrefs()
  const assisted = ws.desktop?.local && <Button onClick={()=>ui.dialog('assistant')}>Assisted design</Button>
  const advanced = simple && <Button onClick={()=>prefs.set({simple:false})}>Show advanced tools</Button>
  const guide = ws.repo.ofKind('group').some(g=>ws.access.can(g,'write')) && <Button onClick={()=>ui.dialog('guide')}>Build from steps</Button>
  if (!models.length) return <Empty title="No models yet"><p>Create the first model, or import one from ARIS or a BPMN tool.</p><div className="row center"><Button kind="primary" onClick={() => ui.dialog('new-model', {})}>New model</Button><Button onClick={() => ui.dialog('import', {})}>Import file</Button>{guide}{assisted}{advanced}</div></Empty>
  const row = (id: Id) => { const m = ws.repo.need('model', id); return <li key={id}><button onClick={() => openModel(ws, id)}><ModelIcon type={m.type} size={17} /><span><strong dir="auto">{label(m)}</strong><small>{modelType(m.type).name}</small></span><span className={`status ${m.status}`}>{statusName(m.status)}</span></button></li> }
  return (
    <div className="overview"><div>
      <div className="home-head"><h1>Models</h1><div className="row">{advanced}{assisted}{guide}<Button kind="primary" onClick={() => ui.dialog('new-model', {})}>New model</Button></div></div>
      {(['favorites','recent'] as const).map(list=>{const ids=savedIds(ws,list);return ids.length>0 && <section key={list}><h2>{list==='favorites'?'Favorites':'Recently opened'}</h2><ul className="model-list">{ids.map(row)}</ul></section>})}
      {landscape.length > 0 && <section><h2>Start here</h2><ul className="model-list">{landscape.map(m => row(m.id))}</ul></section>}
      {reviews.length > 0 && <section><h2>Waiting for review</h2><ul className="model-list">{reviews.map(m => row(m.id))}</ul></section>}
      {mine.length > 0 && <section><h2>Open comments</h2><ul className="model-list">{mine.slice(0, 5).map(c => { const t = ws.repo.get(c.targetId), at = t?.kind === 'model' ? t.id : ws.repo.occsOfDef(c.targetId)[0]?.modelId; return <li key={c.id}><button onClick={() => { if (at) openModel(ws, at, t?.kind === 'obj' ? ws.repo.occsOfDef(t.id).filter(o => o.modelId === at).map(o => o.id) : []); ui.dialog('inspector-tab', { tab: 'comments' }) }}><span><strong dir="auto">{c.text}</strong><small>{c.author} on {label(t)}, {ago(c.at)}</small></span></button></li> })}</ul></section>}
      <section><h2>All models</h2><ul className="model-list">{recent.slice(0, all ? undefined : 12).map(m => row(m.id))}</ul>{recent.length > 12 && !all && <button className="link" onClick={() => setAll(true)}>Show all {recent.length}</button>}</section>
    </div></div>
  )
}
