/**
 * A late-bound way to run an app command, for modules that the command list itself imports (the
 * text editor's key bindings). `appCommands.ts` installs the runner when it loads.
 */
let runner: ((id: string) => boolean) | null = null;

export function setCommandRunner(fn: (id: string) => boolean): void {
  runner = fn;
}

/** Run app command `id` if it is enabled; whether it ran. */
export function runCommand(id: string): boolean {
  return runner?.(id) ?? false;
}
