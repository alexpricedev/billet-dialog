export interface DialogLinkOptions {
    /** Called with the dialog after it is in the document, before promotion. */
    onAdopt?: (dialog: HTMLDialogElement, source: Document) => void;
    /**
     * Called after a form posted in place has replaced the page's
     * `[data-bd-swap]` regions, with the new ones — the host's seam for
     * re-running whatever its markup needs. Before any dialog is adopted.
     */
    onSwap?: (regions: Element[], source: Document) => void;
    /** Override for tests. @default globalThis.fetch */
    fetch?: typeof fetch;
}
/**
 * Turn every `<a data-bd-link>` into an in-place dialog open.
 *
 * Returns a cleanup that removes both listeners and tears down any dialog
 * still on screen.
 */
export declare function wireDialogLinks({ onAdopt, onSwap, fetch: fetchImpl, }?: DialogLinkOptions): () => void;
