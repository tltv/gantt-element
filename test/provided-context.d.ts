import 'vitest';

declare module 'vitest' {
  export interface ProvidedContext {
    /** Pause (ms) after each render and before each cleanup; 0 = full speed. Set by `vitest --mode visual`. */
    slowMo: number;
  }
}
