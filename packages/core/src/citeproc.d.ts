// citeproc-js ships no types; csl.ts describes the parts it uses. Referenced from csl.ts, so every
// package that compiles core's sources sees it.
declare module 'citeproc' {
  const CSL: { Engine: new (sys: object, style: string, lang?: string) => unknown };
  export default CSL;
}
