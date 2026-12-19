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
  /** a short note after the prompt, such as "opened ↗" after enter */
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
    /** for a pose close in by the sitter: the last handle of the curve the camera flies in on, as an offset
     * from where the pose puts the camera, for a camera on his right (mirrored on his left). The next view
     * flies back the same way */
    arrive?: [number, number, number];
    /** the trip flies on into the screen around `look`, still moving as it arrives, and the lens widens only as
     * fast as the camera closes in, so the screen only ever grows */
    dive?: boolean;
    /** world-space waypoints to fly through instead, when no curve from `arrive` clears every voxel */
    via?: [number, number, number][];
    /** the distance and lens for a window of this aspect, applied again at each resize */
    refit?: (aspect: number) => { r: number; fov: number };
  }): void;
  /** shows the projects picker on the monitor instead of the terminals; null brings the terminals back */
  setScreen(screen: { view: PickerView } | null): void;
  /** what a pointer at these page coordinates is over on the monitor, or null when it misses the screen */
  screenHit(clientX: number, clientY: number): ScreenHit | null;
  /** while locked the scene ignores the wheel and drags, so the page can scroll over it */
  setLocked(locked: boolean): void;
}

export function startDesk(options: {
  stage: HTMLElement;
  /** the colour of the void around the desk */
  backdrop?: "white" | "black";
  /** called once, right after the first frame that has the voxels in it is drawn */
  onFirstFrame?: () => void;
}): DeskHandle;
