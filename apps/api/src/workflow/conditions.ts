export type WorkflowCondition = { field: string; operator?: "EQ"|"NE"|"GT"|"GTE"|"LT"|"LTE"|"IN"; value: string|number|string[] };
export type WorkflowConditionContext = Record<string, string|number|null|undefined>;
export function matchesWorkflowCondition(context: WorkflowConditionContext, condition: WorkflowCondition): boolean {
  const current=context[condition.field], expected=condition.value;
  if(current===undefined||current===null) return false;
  switch(condition.operator||"EQ") {
    case "EQ": return String(current)===String(expected);
    case "NE": return String(current)!==String(expected);
    case "GT": return Number.isFinite(Number(current))&&Number.isFinite(Number(expected))&&Number(current)>Number(expected);
    case "GTE": return Number.isFinite(Number(current))&&Number.isFinite(Number(expected))&&Number(current)>=Number(expected);
    case "LT": return Number.isFinite(Number(current))&&Number.isFinite(Number(expected))&&Number(current)<Number(expected);
    case "LTE": return Number.isFinite(Number(current))&&Number.isFinite(Number(expected))&&Number(current)<=Number(expected);
    case "IN": return Array.isArray(expected)&&expected.map(String).includes(String(current));
    default: return false;
  }
}
