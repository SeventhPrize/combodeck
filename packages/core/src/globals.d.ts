// Runtime globals that core relies on and that exist in both Node (19+) and browsers.
// Declared here because core compiles without DOM or Node type libraries (see CLAUDE.md rule 1).
declare var crypto: { randomUUID(): string };

