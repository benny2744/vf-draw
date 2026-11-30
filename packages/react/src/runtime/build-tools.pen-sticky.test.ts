/**
 * The pen must stay armed after a stroke commits.
 *
 * This guards the production defect where each stylus stroke disarmed the pen (the shape tools'
 * "draw then immediately adjust" auto-revert to select was shared by `FreedrawTool` through
 * `shapeToolDeps.onCreated`), forcing students to re-tap the pen between every stroke. Shapes keep
 * the auto-revert — the reported fix must not regress them.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { Scene } from "@benny2744/engine";
import type { Camera } from "@benny2744/engine";
import { buildTools } from "./build-tools";
import { FREEDRAW_TOOL_NAME, HIGHLIGHTER_TOOL_NAME, RECTANGLE_TOOL_NAME, SELECT_TOOL_NAME } from "./tool-names";

const NO_MODS = { shift: false, alt: false, ctrl: false, meta: false };
const CAMERA: Camera = { scrollX: 0, scrollY: 0, zoom: 1 };

function fakeDocument() {
  const ctx = {
    font: "",
    measureText: (text: string) => ({ width: text.length * 8 }),
  };
  return {
    createElement: (tag: string) => (tag === "canvas" ? { getContext: () => ctx } : {}),
  };
}

function build(toolLock: boolean) {
  vi.stubGlobal("document", fakeDocument());
  try {
    const scene = new Scene();
    const container = { clientWidth: 800, clientHeight: 600 } as unknown as HTMLElement;
    const built = buildTools(container, scene, () => CAMERA, () => {}, () => "light", () => toolLock);
    return { scene, ...built };
  } finally {
    vi.unstubAllGlobals();
  }
}

function drawStroke(built: ReturnType<typeof build>, toolName: string): void {
  const machine = built.toolStateMachine;
  expect(machine.setTool(toolName)).toBe(true);
  machine.dispatchGestureStart({ x: 10, y: 10 }, NO_MODS, 0.6, "pen");
  machine.dispatchGestureMove({ x: 40, y: 30 }, NO_MODS, 0.6, "pen");
  machine.dispatchGestureMove({ x: 70, y: 55 }, NO_MODS, 0.6, "pen");
  machine.dispatchGestureEnd({ x: 90, y: 70 }, NO_MODS, 0.6, "pen");
}

function drawRectangle(built: ReturnType<typeof build>): void {
  const machine = built.toolStateMachine;
  expect(machine.setTool(RECTANGLE_TOOL_NAME)).toBe(true);
  machine.dispatchGestureStart({ x: 0, y: 0 }, NO_MODS, undefined, "mouse");
  machine.dispatchGestureMove({ x: 60, y: 40 }, NO_MODS, undefined, "mouse");
  machine.dispatchGestureEnd({ x: 120, y: 80 }, NO_MODS, undefined, "mouse");
}

describe("buildTools — pen stickiness", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("keeps the pen armed after a committed stroke (tool lock off)", () => {
    const built = build(false);
    drawStroke(built, FREEDRAW_TOOL_NAME);
    expect(built.scene.getElements().some((element) => element.type === "freedraw")).toBe(true);
    expect(built.toolStateMachine.getActiveToolName()).toBe(FREEDRAW_TOOL_NAME);
  });

  it("keeps the highlighter armed after a committed stroke (tool lock off)", () => {
    const built = build(false);
    drawStroke(built, HIGHLIGHTER_TOOL_NAME);
    expect(built.toolStateMachine.getActiveToolName()).toBe(HIGHLIGHTER_TOOL_NAME);
  });

  it.each([FREEDRAW_TOOL_NAME, HIGHLIGHTER_TOOL_NAME])("draws successive overlapping strokes and a dot with %s, without selecting", (toolName) => {
    const built = build(false);
    const machine = built.toolStateMachine;
    expect(machine.setTool(toolName)).toBe(true);
    for (const [start, end] of [[{ x: 10, y: 10 }, { x: 90, y: 70 }], [{ x: 40, y: 30 }, { x: 80, y: 20 }], [{ x: 50, y: 40 }, { x: 50, y: 40 }]]) {
      machine.dispatchGestureStart(start!, NO_MODS, 0.6, "pen");
      if (start!.x !== end!.x || start!.y !== end!.y) machine.dispatchGestureMove(end!, NO_MODS, 0.6, "pen");
      machine.dispatchGestureEnd(end!, NO_MODS, 0.6, "pen");
      expect(built.selectionState.size).toBe(0);
      expect(machine.getActiveToolName()).toBe(toolName);
    }
    expect(built.scene.getElements().filter((element) => element.type === "freedraw")).toHaveLength(3);
    expect(built.historyStack.undo()).toHaveLength(2);
    expect(built.historyStack.undo()).toHaveLength(1);
    expect(built.historyStack.undo()).toHaveLength(0);
  });

  it.each([FREEDRAW_TOOL_NAME, HIGHLIGHTER_TOOL_NAME])("clears a selected shape on entering %s, even with tool lock", (toolName) => {
    const built = build(true);
    drawRectangle(built);
    const shape = built.scene.getElements()[0]!;
    built.selectionState.selectOnly([shape.id]);
    expect(built.toolStateMachine.setTool(toolName)).toBe(true);
    expect(built.selectionState.size).toBe(0);
    drawStroke(built, toolName);
    expect(built.selectionState.size).toBe(0);
    expect(built.toolStateMachine.getActiveToolName()).toBe(toolName);
  });

  it("changes only future ink defaults but permits deliberate selection and editing", () => {
    const built = build(false);
    drawStroke(built, FREEDRAW_TOOL_NAME);
    const first = built.scene.getElements()[0]!;
    built.styleState.applyToSelection({ strokeColor: "#e03131", strokeWidth: 4 });
    expect(built.scene.getElement(first.id)?.strokeColor).toBe(first.strokeColor);
    expect(built.scene.getElement(first.id)?.strokeWidth).toBe(first.strokeWidth);
    const machine = built.toolStateMachine;
    machine.dispatchGestureStart({ x: 150, y: 150 }, NO_MODS, 0.6, "pen");
    machine.dispatchGestureMove({ x: 180, y: 180 }, NO_MODS, 0.6, "pen");
    machine.dispatchGestureEnd({ x: 200, y: 200 }, NO_MODS, 0.6, "pen");
    expect(built.scene.getElements()[1]).toMatchObject({ strokeColor: "#e03131", strokeWidth: 4 });
    expect(machine.setTool(SELECT_TOOL_NAME)).toBe(true);
    machine.dispatchGestureStart({ x: 40, y: 30 }, NO_MODS, undefined, "mouse");
    machine.dispatchGestureEnd({ x: 40, y: 30 }, NO_MODS, undefined, "mouse");
    expect(built.selectionState.isSelected(first.id)).toBe(true);
    built.styleState.applyToSelection({ strokeColor: "#1971c2" });
    expect(built.scene.getElement(first.id)?.strokeColor).toBe("#1971c2");
  });

  it("still reverts a committed rectangle to the select tool", () => {
    const built = build(false);
    drawRectangle(built);
    expect(built.scene.getElements().length).toBeGreaterThan(0);
    expect(built.toolStateMachine.getActiveToolName()).toBe(SELECT_TOOL_NAME);
    expect(built.selectionState.isSelected(built.scene.getElements()[0]!.id)).toBe(true);
  });
});

