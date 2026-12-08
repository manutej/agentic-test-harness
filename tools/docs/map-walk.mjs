// @ts-check
// Walking a map: pure, and shared. Node uses it to check every walk; the page inlines the same text to replay
// one. Keep it free of imports and of anything a browser does not have.

/** @typedef {{ name: string, label: string, who: string, does: string, gate?: boolean, passes?: string[], effect?: boolean, repeatable?: boolean }} MapNode */
/** @typedef {{ from: string, to: string, when: string, stop?: string, tone?: string }} MapEdge */
/** @typedef {{ name: string, takes: string[], ends: string }} MapWalk */
/** @typedef {{ format: string, name: string, kind: string, title: string, question: string, covers: { file: string, section?: string, until?: string }[], seen: { digest: string, by: string }, start: string, nodes: MapNode[], edges: MapEdge[], walks: MapWalk[] }} FlowMap */
/** @typedef {{ kind: "start" | "node" | "edge" | "stop", node?: string, edge?: number, reason?: string }} Frame */

/**
 * Follow one walk. At a step with a single line marked `always`, that line is taken. Anywhere else the next
 * answer in `takes` names the condition that holds.
 * @param {FlowMap} map
 * @param {string[]} takes
 * @returns {{ frames: Frame[], reason: string, problem: string }}
 */
export function walkMap(map, takes) {
  /** @type {Frame[]} */
  var frames = [{ kind: "start", node: map.start }];
  var cur = map.start, k = 0, reason = "", problem = "";
  // each answer can carry the run once round every step; past that, the walk is going round a loop of `always` lines
  var cap = map.nodes.length * (takes.length + 1) + 2;
  for (var n = 0; n < cap; n++) {
    if (cur === "END") break;
    frames.push({ kind: "node", node: cur });
    var outs = [];
    for (var i = 0; i < map.edges.length; i++) if (map.edges[i].from === cur) outs.push(i);
    var pick = -1;
    if (outs.length === 1 && map.edges[outs[0]].when === "always") pick = outs[0];
    else if (k < takes.length) {
      for (var j = 0; j < outs.length; j++) if (map.edges[outs[j]].when === takes[k]) { pick = outs[j]; break; }
      if (pick < 0) { problem = "at " + cur + ", no line is marked " + takes[k]; break; }
      k++;
    } else { problem = "the walk ran out of answers at " + cur; break; }
    frames.push({ kind: "edge", edge: pick });
    reason = map.edges[pick].stop || "";
    cur = map.edges[pick].to;
  }
  if (!problem && cur !== "END") problem = "the walk did not reach END in " + cap + " steps";
  if (!problem && k < takes.length) problem = "the walk reached END with answers left over";
  frames.push({ kind: "stop", reason: problem ? "map_dead_end" : reason });
  return { frames: frames, reason: problem ? "map_dead_end" : reason, problem: problem };
}
