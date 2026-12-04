/**
 * Constructor type for class mixins (Lit's mixin pattern). TypeScript requires
 * a mixin's base constructor to take `...args: any[]`.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Constructor<T = object> = new (...args: any[]) => T;
