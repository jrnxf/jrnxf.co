/** a project as the picker on the monitor shows it in its preview pane */
export interface PickerProject {
  name: string;
  lang: string;
  stars: number;
  /** when it was last pushed, in words: "today", "6 days ago" */
  pushed: string;
  blurb: string;
  /** the shell command that installs it, if there is one */
  install?: string;
  links: string[];
}

/** the projects picker's state, painted on the monitor (see picker.js) */
export interface PickerView {
  query: string;
  caret: number;
  /** a short note after the prompt, such as the link that just opened */
  flash: string;
  /** the index of the row under the cursor; 0 is the bottom row, next to the prompt */
  cursor: number;
  /** how many projects there are, matched or not */
  total: number;
  rows: { name: string; lang: string; stars: number; positions: number[] }[];
  /** the link under the mouse, underlined */
  hover: string | null;
  project: PickerProject | null;
}

export type ScreenHit =
  | { kind: "row"; index: number }
  | { kind: "link"; href: string }
  | { kind: "screen" };

export interface DeskHandle {
  destroy(): void;
  /** flies the camera to a pose, or back to the opening view when none is given */
  flyTo(pose?: {
    th: number;
    ph: number;
    r: number;
    look: [number, number, number];
    /** the lens's vertical field of view in degrees; 32 when not given */
    fov?: number;
    /** world-space waypoints the camera flies through on its way; the next view flies back through them */
    via?: [number, number, number][];
  }): void;
  /** shows the projects picker on the monitor instead of the terminals; null brings the terminals back */
  setScreen(screen: { view: PickerView } | null): void;
  /** what a pointer at these page coordinates is over on the monitor, or null when it misses the screen */
  screenHit(clientX: number, clientY: number): ScreenHit | null;
  /** the figure types this key (a KeyboardEvent code) on the desk, or with "pointer" puts a hand on the trackpad; only while the picker is up */
  press(code: string): void;
  /** while locked the scene ignores the wheel and drags, so the page can scroll over it */
  setLocked(locked: boolean): void;
}

export function startDesk(options: {
  stage: HTMLElement;
  /** the colour of the void around the desk */
  backdrop?: "white" | "black";
}): DeskHandle;
