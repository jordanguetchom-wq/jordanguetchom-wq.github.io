// The page also runs inside Claude, which offers a way to keep state across a reload.
interface Window {
  claude?: { hot?: { data?: unknown; ready?: (start: (saved: unknown) => void) => void; snapshot?: (save: () => unknown) => void } };
}
