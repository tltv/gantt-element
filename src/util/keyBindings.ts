/*
 * Configurable keys of the keyboard navigation: key combinations like
 * "Ctrl+Shift+Enter" for the actions of each focus level.
 */

/** Key combination, e.g. `Enter` or `Ctrl+Shift+Enter`, or several alternatives. `null` disables the action. */
export type GanttKeyBinding = string | readonly string[] | null;

/** Keys when the content is focused. */
export interface GanttContentKeyBindings {
    /** Focus the first visible row. */
    enter?: GanttKeyBinding;
    /** Fire `ganttBackgroundClick`. */
    click?: GanttKeyBinding;
    /** Remove the focus from the gantt. */
    leave?: GanttKeyBinding;
}

/** Keys when a row is focused. */
export interface GanttRowKeyBindings {
    /** Focus the previous row. */
    up?: GanttKeyBinding;
    /** Focus the next row. */
    down?: GanttKeyBinding;
    /** Scroll left. */
    left?: GanttKeyBinding;
    /** Scroll right. */
    right?: GanttKeyBinding;
    /** Focus the row's step. */
    enter?: GanttKeyBinding;
    /** Fire `ganttBackgroundClick` for the row. */
    click?: GanttKeyBinding;
    /** Focus the content. */
    back?: GanttKeyBinding;
}

/** Keys when a step is focused. */
export interface GanttStepKeyBindings {
    /** Focus the step of the previous row. */
    up?: GanttKeyBinding;
    /** Focus the step of the next row. */
    down?: GanttKeyBinding;
    /** Focus the previous step in the row. */
    left?: GanttKeyBinding;
    /** Focus the next step in the row. */
    right?: GanttKeyBinding;
    /** Start move mode. */
    enter?: GanttKeyBinding;
    /** Fire `ganttStepClick`. */
    click?: GanttKeyBinding;
    /** Focus the row. */
    back?: GanttKeyBinding;
    /** Focus the content. */
    leave?: GanttKeyBinding;
}

/** Keys when a step is in move mode. */
export interface GanttMoveKeyBindings {
    /** Move to the previous row. */
    up?: GanttKeyBinding;
    /** Move to the next row. */
    down?: GanttKeyBinding;
    /** Move earlier. */
    left?: GanttKeyBinding;
    /** Move later. */
    right?: GanttKeyBinding;
    /** Move the start earlier. */
    startLeft?: GanttKeyBinding;
    /** Move the start later. */
    startRight?: GanttKeyBinding;
    /** Move the end earlier. */
    endLeft?: GanttKeyBinding;
    /** Move the end later. */
    endRight?: GanttKeyBinding;
    /** Accept the new position. */
    accept?: GanttKeyBinding;
    /** Cancel the move. */
    cancel?: GanttKeyBinding;
}

/** Keys of the gantt's keyboard navigation by what is focused. Actions left out keep their default keys. */
export interface GanttKeyBindings {
    content?: GanttContentKeyBindings;
    row?: GanttRowKeyBindings;
    step?: GanttStepKeyBindings;
    move?: GanttMoveKeyBindings;
}

export type KeyLevel = keyof GanttKeyBindings;

/** An action with its focus level, e.g. `row.enter`. */
export type KeyAction = { [L in KeyLevel]: `${L}.${keyof GanttKeyBindings[L] & string}` }[KeyLevel];

type AllBindings = { readonly [L in KeyLevel]-?: { readonly [A in keyof GanttKeyBindings[L]]-?: GanttKeyBinding } };

/** The default keys. */
export const DEFAULT_KEY_BINDINGS: AllBindings = Object.freeze({
    content: Object.freeze({ enter: 'Enter', click: 'Space', leave: 'Escape' }),
    row: Object.freeze({
        up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight',
        enter: 'Enter', click: 'Space', back: Object.freeze(['Backspace', 'Escape']),
    }),
    step: Object.freeze({
        up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight',
        enter: 'Enter', click: 'Space', back: 'Backspace', leave: 'Escape',
    }),
    move: Object.freeze({
        up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight',
        startLeft: 'Shift+ArrowLeft', startRight: 'Shift+ArrowRight',
        // Meta: Ctrl with an arrow key may be reserved by macOS
        endLeft: Object.freeze(['Ctrl+ArrowLeft', 'Meta+ArrowLeft']),
        endRight: Object.freeze(['Ctrl+ArrowRight', 'Meta+ArrowRight']),
        accept: 'Enter', cancel: 'Escape',
    }),
});

type Modifier = 'ctrl' | 'shift' | 'alt' | 'meta';
type KeyCombination = Record<Modifier, boolean> & { key: string };

/** Parsed bindings of a focus level, in the order they are matched. */
export type ParsedKeyBindings = Record<KeyLevel, Array<{ action: KeyAction, combination: KeyCombination }>>;

const MODIFIERS: Record<string, Modifier> = {
    ctrl: 'ctrl', control: 'ctrl', shift: 'shift', alt: 'alt', option: 'alt', meta: 'meta', cmd: 'meta', command: 'meta',
};

const KEY_ALIASES: Record<string, string> = {
    space: ' ', esc: 'escape', up: 'arrowup', down: 'arrowdown', left: 'arrowleft', right: 'arrowright', del: 'delete', plus: '+',
};

/** Parses e.g. "Ctrl+Shift+Enter". Case and spaces around the parts don't matter. Returns null for an invalid value. */
export function parseKeyCombination(value: string): KeyCombination | null {
    if (typeof value !== 'string') {
        return null;
    }
    const parts = value === ' ' ? ['space'] : value.split('+').map(part => part.trim().toLowerCase());
    const name = parts.pop();
    if (!name || name in MODIFIERS || parts.some(part => !(part in MODIFIERS))) {
        return null;
    }
    const combination: KeyCombination = { ctrl: false, shift: false, alt: false, meta: false, key: KEY_ALIASES[name] ?? name };
    parts.forEach(part => combination[MODIFIERS[part]] = true);
    return combination;
}

/** Letter or digit of the physical key on a US keyboard, e.g. "n" for KeyN. */
function getCodeKey(code: string): string | null {
    return /^(?:Key([A-Z])|Digit(\d))$/.exec(code)?.slice(1).find(Boolean)?.toLowerCase() ?? null;
}

/** Whether the event is the key combination, with exactly its modifiers. */
export function matchesKey(event: KeyboardEvent, combination: KeyCombination): boolean {
    // AltGr types characters, e.g. @; it's reported as Ctrl+Alt on Windows
    const altGraph = event.getModifierState('AltGraph');
    const ctrl = event.ctrlKey && !altGraph;
    const alt = event.altKey && !altGraph;
    if (ctrl !== combination.ctrl || alt !== combination.alt || event.metaKey !== combination.meta) {
        return false;
    }
    const key = event.key.toLowerCase();
    if (key === combination.key) {
        // Shift may be needed to type a symbol, e.g. "?"
        const symbol = key.length === 1 && key !== ' ' && key === key.toUpperCase();
        return event.shiftKey === combination.shift || (symbol && !combination.shift);
    }
    // The character differs with Shift (Shift+1), Alt on macOS (Alt+N) and non-Latin keyboard layouts (Ctrl+K).
    const byCode = event.shiftKey || alt || key.charCodeAt(0) > 127;
    return byCode && event.shiftKey === combination.shift && getCodeKey(event.code) === combination.key;
}

/**
 * The given bindings with the defaults for the actions left out. The given
 * ones are matched first, so a key taken from another action's default works.
 * Invalid ones are ignored with a warning.
 */
export function parseKeyBindings(bindings: GanttKeyBindings | null | undefined): ParsedKeyBindings {
    const warn = (what: string) => console.warn(`Invalid keyBindings: ${what}`);
    const parsed: ParsedKeyBindings = { content: [], row: [], step: [], move: [] };
    Object.keys(bindings ?? {}).filter(level => !Object.keys(parsed).includes(level)).forEach(level => warn(`unknown "${level}"`));
    (Object.keys(parsed) as KeyLevel[]).forEach(level => {
        const defaults: Record<string, GanttKeyBinding> = DEFAULT_KEY_BINDINGS[level];
        const given: Record<string, GanttKeyBinding | undefined> = { ...bindings?.[level] };
        const add = (name: string, binding: GanttKeyBinding) => {
            const values: readonly string[] = Array.isArray(binding) ? binding : binding ? [binding as string] : [];
            values.forEach(value => {
                const combination = parseKeyCombination(value);
                if (combination) {
                    parsed[level].push({ action: `${level}.${name}` as KeyAction, combination });
                } else {
                    warn(`"${value}" for ${level}.${name}, expected a key like "Enter" or "Ctrl+Shift+Enter"`);
                }
            });
        };
        const isGiven = (name: string) => given[name] !== undefined;
        Object.keys(given).filter(isGiven).forEach(name => {
            if (Object.keys(defaults).includes(name)) {
                add(name, given[name]);
            } else {
                warn(`unknown "${level}.${name}"`);
            }
        });
        Object.keys(defaults).filter(name => !isGiven(name)).forEach(name => add(name, defaults[name]));
    });
    return parsed;
}
