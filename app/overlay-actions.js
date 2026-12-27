// Canonical overlay steps use the same 0–1000 coordinates as desktop actions.
// Never infer desktop input from prose or turn an unrecognized action into a click.
const isMark = (step) => ["label", "box", "line"].includes(step?.action);
function normalizeMarks(steps) {
  if (!Array.isArray(steps)) return steps;
  return steps.map((step) => {
    if (!step || Object.hasOwn(step, "ref")) return step;
    const alias = ["ring", "mark", "highlight", "pointer"].includes(
      step.action,
    );
    if (!alias && !isMark(step)) return step;
    const action = !alias
      ? step.action
      : step.action === "ring" || step.w != null || step.h != null
        ? "box"
        : "label";
    const result = { ...step, action };
    if (!Object.hasOwn(step, "effect")) result.effect = "none";
    if (alias && action === "label" && step.text == null)
      result.text = step.label ?? "•";
    return result;
  });
}
const markPrompt =
  "Use the desktop tool for visual marking. Return steps with action box (x,y,w,h) for a ring, label (x,y,text) for a point, or line (x,y,w,h). Use effect none, coordinates 0–1000, and one step per mark. Never substitute narration for drawing. Do not click or type.";
const noMark = "No overlay was drawn. Ask again or specify the target.";
const asksForMark = (text) =>
  typeof text === "string" &&
  /(?:^(?:(?:please|can you|could you|would you)\s+)*(?:mark(?!\s+.*\bas (?:read|unread|done|complete|spam)\b)|highlight|point (?:to|at)|circle|outline)\b|\b(?:draw|show|add|place|put|make)\b.{0,55}\b(?:marks?|rings?|overlay|box|marker|pointer|highlight|circle|labels?)\b|\b(?:dry[- ]run|overlay)\b.{0,60}\bmark(?:ing)?\b)/i.test(
    text.trim(),
  );
const claimsMark = (text) =>
  typeof text === "string" &&
  /(?:\b(?:i(?:['’]ve| have)?|we(?:['’]ve| have)?|has been|have been|was|is|are)\s+(?:now |successfully |already |just )?(?:marked|highlighted|circled|outlined|annotated|pointed (?:at|to))\b|^\s*(?:marked|highlighted|circled|outlined)\b|\b(?:drew|drawn|placed|added|displayed|put)\b.{0,60}\b(?:ring|marker|label|overlay|box|pointer|highlight|circle)\b|\b(?:marking sequence|overlay|marker|ring) (?:is |was )?(?:now )?(?:complete|visible|placed|drawn|displayed)\b)/i.test(
    text,
  );
module.exports = {
  isMark,
  normalizeMarks,
  markPrompt,
  noMark,
  asksForMark,
  claimsMark,
};
