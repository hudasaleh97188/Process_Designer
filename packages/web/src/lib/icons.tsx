import { AppWindow, Boxes, ChartNoAxesCombined, Columns3, Compass, Database, FileText, Flag, GitFork, Grid3x3, Lightbulb, ListTree, Map as MapIcon, Network, Package, Route, ScanSearch, ShieldAlert, Shapes, Target, Workflow, type LucideIcon } from 'lucide-react'
import { modelType } from '@pd/core'

const byType: Record<string, LucideIcon> = {
  vacd: Flag, epc: Workflow, epcLanes: Columns3, bpmn: Workflow, functionTree: ListTree, fad: ScanSearch, orgChart: Network, dataModel: Database, terms: FileText, infoCarriers: FileText, applications: AppWindow, itLandscape: Boxes, productTree: Package,
  objectives: Target, kpiTree: ChartNoAxesCombined, strategyMap: MapIcon, riskControl: ShieldAlert, knowledgeMap: Lightbulb, capabilityMap: Grid3x3, journey: Route, matrix: Grid3x3, general: Shapes,
}
export function ModelIcon({ type, size = 15 }: { type: string; size?: number }) { const I = byType[type] ?? (modelType(type).layout.kind === 'tree' ? GitFork : Compass); return <I size={size} strokeWidth={1.7} className="model-icon" aria-hidden="true" /> }
