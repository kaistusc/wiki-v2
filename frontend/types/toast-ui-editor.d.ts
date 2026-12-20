// Toast UI 3.2.2 ships declarations but omits them from its package exports.
declare module '@toast-ui/editor' {
  const Editor: typeof import('../node_modules/@toast-ui/editor/types').default;
  export default Editor;
}
