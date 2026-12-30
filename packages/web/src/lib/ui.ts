import { create } from 'zustand'
import type { CopyMode, Issue, ModelDiff, SimulationResult } from '@pd/core'

export type BottomPanel = 'issues' | 'simulation' | undefined
/** State of the editor that is not part of the database. */
export interface UiState {
  tabs: string[]
  active: string | undefined
  /** Selected occurrences, connections and shapes of the active model. */
  selection: string[]
  /** Item selected in the explorer or a list; shown in the inspector when nothing is selected in the model. */
  focus: string | undefined
  /** Symbol waiting to be placed with a click. */
  placing: { symbol: string; defId?: string; fragment?: string; shape?: 'text' | 'note' | 'rect' | 'ellipse'; /** Tool that adds or removes space. */ room?: boolean } | undefined
  panel: BottomPanel
  palette: boolean
  issues: Issue[]
  /** Overlay from a simulation: value between 0 and 1 per occurrence. */
  heat: { modelId: string; values: Map<string, { t: number; text: string }>; result: SimulationResult } | undefined
  diff: { modelId: string; diff: ModelDiff; title: string } | undefined
  /** Occurrences to show; everything else is faded. */
  spotlight: Set<string> | undefined
  dialog: { kind: string; [k: string]: unknown } | undefined
  /** Asks the canvas to bring something into view. */
  reveal: { ids: string[]; n: number } | undefined
  editing: string | undefined
}
export const useUi = create<UiState>(() => ({ tabs: [], active: undefined, selection: [], focus: undefined, placing: undefined, panel: undefined, palette: false, issues: [], heat: undefined, diff: undefined, spotlight: undefined, dialog: undefined, reveal: undefined, editing: undefined }))
export const ui = {
  get: useUi.getState, set: useUi.setState,
  select(ids: string[], focus?: string) { useUi.setState({ selection: ids, ...(ids.length ? { focus: undefined } : {}), ...(focus !== undefined ? { focus } : {}) }) },
  reveal(ids: string[]) { useUi.setState(s => ({ reveal: { ids, n: (s.reveal?.n ?? 0) + 1 } })) },
  dialog(kind: string, props: Record<string, unknown> = {}) { useUi.setState({ dialog: { kind, ...props } }) },
  close() { useUi.setState({ dialog: undefined }) },
}
export type { CopyMode }
