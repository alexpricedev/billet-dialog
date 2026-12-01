import { activateDialog, releaseDialog } from "./activate.js";

/*
 * Dialog routes: open a modal over the page instead of loading a new one.
 *
 * A *modal route* is a URL whose only job is to render a page with one dialog
 * open — `/projects/7/spaces/room/3` is the project overview plus the space
 * details. Following it is a full navigation, so the page behind the dialog is
 * re-fetched, re-rendered and scrolled to the top before the dialog appears,
 * and dismissing it costs a second load back.
 *
 * This file fetches that URL instead, lifts the dialog out of the response,
 * shows it over what is already on screen and puts the URL in the address bar.
 * Back, Escape and the close link all return to the page underneath with its
 * scroll position untouched, because it never went anywhere.
 *
 * Two promises hold the whole thing up:
 *
 *   - **The navigation is the floor.** Every failure — a non-ok response, a
 *     redirect somewhere else, no dialog in the body, a thrown fetch — falls
 *     through to `location.assign(href)`. This can only ever be faster than
 *     following the link, never a dead end.
 *   - **The link stays a real link.** `data-bd-link` is an enhancement on top
 *     of a URL that really renders the dialog server-side, so a page with no
 *     JavaScript, a middle click and a Cmd-click all keep working.
 *
 * ## Forms, the same way
 *
 * A dialog's form posts, and the server answers with a redirect — back to the
 * page, or on to the next dialog over it (`?add=structure` posts, then lands
 * on `?add=rooms&area=…`). Followed for real, that is the same full load the
 * links avoid, and the reader is thrown back to the top of the page.
 *
 * `<form data-bd-form>` posts with `fetch` instead and follows the redirect.
 * When it lands on the page already on screen, the page's own
 * `[data-bd-swap][id]` regions are replaced with the response's (the new row,
 * the flash message), the old dialog goes and the response's dialog — if it
 * has one — is shown over the page in its place. The scroll position never
 * moves. Everything else is the browser's: a redirect to another page is
 * followed, and a failure re-posts the form for real.
 */

/** The opt-in. Nothing can be known about a URL without fetching it, so the
 *  host declares which of its links are dialog routes. */
const LINK_SELECTOR = "a[data-bd-link][href]";

const DIALOG_SELECTOR = "dialog[data-bd-root][open]";

/** The opt-in for a form, for the same reason as a link's. */
const FORM_SELECTOR = "form[data-bd-form]";

/** The parts of the page a form's response replaces. Matched by `id`. */
const SWAP_SELECTOR = "[data-bd-swap][id]";

/** Set on the link while its page is in flight. A styling hook; we draw nothing. */
const LOADING_ATTR = "data-bd-loading";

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

/** The history entry this file writes, so a `popstate` can be recognised. */
interface LinkState {
  bdLink?: string;
}

interface OpenDialog {
  href: string;
  dialog: HTMLDialogElement;
  /** `viaPopstate` skips the `history.back()`: the browser already moved. */
  close: (viaPopstate: boolean) => void;
}

/**
 * Turn every `<a data-bd-link>` into an in-place dialog open.
 *
 * Returns a cleanup that removes both listeners and tears down any dialog
 * still on screen.
 */
export function wireDialogLinks({
  onAdopt,
  onSwap,
  fetch: fetchImpl,
}: DialogLinkOptions = {}): () => void {
  const doc = document;
  const view = doc.defaultView ?? window;
  // Narrower than `typeof fetch` on purpose: this file only ever calls it one
  // way, and the global type carries a `preconnect` property no override has.
  const request: (input: string, init: RequestInit) => Promise<Response> =
    fetchImpl ?? ((input, init) => view.fetch(input, init));

  let current: OpenDialog | null = null;

  const navigate = (href: string): void => {
    view.location.assign(href);
  };

  const state = (): LinkState | null =>
    (view.history.state as LinkState | null) ?? null;

  /** An absolute URL with its fragment removed. */
  const withoutHash = (value: string): string => {
    const url = new URL(value, view.location.href);
    url.hash = "";
    return url.href;
  };

  /**
   * Show a fetched dialog over the page.
   *
   * `push` is a link's: the dialog is a place, and Back is how a reader expects
   * to leave one. `replace` is a form's: the post already took the reader
   * somewhere, so its answer takes the place of the entry they were on rather
   * than stacking a second one, and closing it puts the close href there
   * instead of going back.
   */
  const adopt = (
    found: HTMLDialogElement,
    source: Document,
    href: string,
    mode: "push" | "replace" = "push",
  ): void => {
    // Replacing one adopted dialog with another: drop the first without
    // winding history back, because the second is about to push over it.
    current?.close(true);

    const dialog = doc.adoptNode(found);
    doc.body.append(dialog);

    const previousTitle = doc.title;
    if (source.title) doc.title = source.title;

    if (mode === "push") {
      view.history.pushState({ bdLink: href } satisfies LinkState, "", href);
    } else {
      view.history.replaceState({ bdLink: href } satisfies LinkState, "", href);
    }

    // The host's seam for re-running whatever scripts the dialog's content
    // needs. This file does not execute `<script>` from the fetched document
    // and will not — adopting markup is safe, running code is the host's call.
    onAdopt?.(dialog, source);

    // The `×` and Cancel are real links to `data-bd-close-href` — that is the
    // no-JS dismissal. Left alone they would navigate and undo the whole
    // point, so they are intercepted here and turned into a teardown.
    const closeHref = dialog.dataset.bdCloseHref;
    const closeTarget = closeHref
      ? new URL(closeHref, view.location.href).href
      : null;

    const onDialogClick = (event: MouseEvent) => {
      if (closeTarget === null || event.defaultPrevented) return;
      const anchor = (event.target as Element | null)?.closest?.("a[href]") as
        | HTMLAnchorElement
        | null;
      const target = anchor?.getAttribute("href");
      if (!target) return;
      if (new URL(target, view.location.href).href !== closeTarget) return;
      event.preventDefault();
      close(false);
    };

    let closed = false;
    let release: (() => void) | null = null;

    // One teardown, guarded so it cannot run twice: `activateDialog` calls
    // `dismiss` for Escape, the backdrop *and* a stray `close()`, and the
    // close-link intercept and `popstate` reach it too.
    const close = (viaPopstate: boolean): void => {
      if (closed) return;
      closed = true;
      if (current?.href === href) current = null;

      dialog.removeEventListener("click", onDialogClick as EventListener);
      release?.();
      dialog.remove();
      doc.title = previousTitle;

      if (viaPopstate) return;
      if (mode === "push") {
        // Only when our entry is still the one on top. A `popstate` already
        // moved off it, and a second `back()` would overshoot the page the
        // reader came from.
        if (state()?.bdLink === href) view.history.back();
        return;
      }
      // A form's answer has no entry of its own to go back past: the page
      // behind it is this one, so the close href takes the dialog's place.
      // One on another page is a real navigation, as a server-rendered
      // dialog's would be.
      if (closeTarget === null) return;
      const target = new URL(closeTarget);
      if (target.pathname !== view.location.pathname) {
        navigate(closeTarget);
        return;
      }
      view.history.replaceState(null, "", closeTarget);
    };

    dialog.addEventListener("click", onDialogClick as EventListener);
    current = { href, dialog, close };

    release = activateDialog(dialog, {
      dismiss: () => close(false),
      // Nothing to wait for: the page behind the dialog is already on screen.
      closeOnDismiss: true,
    });
  };

  const open = async (href: string, link: Element): Promise<void> => {
    link.setAttribute(LOADING_ATTR, "");
    try {
      const response = await request(href, {
        credentials: "same-origin",
        headers: { Accept: "text/html" },
      });
      if (!response.ok) return navigate(href);

      // A redirect that landed somewhere else is the server saying this URL is
      // not the dialog any more — a sign-in wall, a deleted row. Follow it for
      // real rather than showing whatever its page happened to contain.
      //
      // The fragment is dropped from both sides first. A dialog route very
      // often carries one — `/library?add=1#add-product` is what scrolls the
      // in-flow panel into view without JavaScript — and a fragment is never
      // sent to the server, so `response.url` comes back without it. Compare
      // the two raw and every such link reads as a redirect and falls through
      // to the navigation this file exists to avoid.
      if (withoutHash(response.url || href) !== withoutHash(href)) {
        return navigate(href);
      }

      const source = new DOMParser().parseFromString(
        await response.text(),
        "text/html",
      );
      const found = source.querySelector<HTMLDialogElement>(DIALOG_SELECTOR);
      if (!found) return navigate(href);

      adopt(found, source, href);
    } catch {
      navigate(href);
    } finally {
      link.removeAttribute(LOADING_ATTR);
    }
  };

  // Every ordinary way of opening a link is handed back to the browser
  // untouched: a new tab, a new window, a download, a different origin.
  const onClick = (event: MouseEvent): void => {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }

    const link = (event.target as Element | null)?.closest?.(
      LINK_SELECTOR,
    ) as HTMLAnchorElement | null;
    if (!link) return;
    if (link.hasAttribute("target") || link.hasAttribute("download")) return;

    const href = link.getAttribute("href");
    if (!href) return;

    const url = new URL(href, view.location.href);
    if (url.origin !== view.location.origin) return;

    event.preventDefault();
    void open(url.href, link);
  };

  /**
   * Let go of the dialog a form was in, without dismissing it: a dismissal
   * would navigate to its close href or wind history back, and the post is
   * already taking the reader somewhere.
   */
  const dropDialogOf = (form: HTMLFormElement): void => {
    const dialog = form.closest("dialog");
    if (!dialog) return;
    if (current?.dialog === dialog) {
      current.close(true);
    } else {
      releaseDialog(dialog);
      dialog.remove();
    }
  };

  /** Replace the page's swap regions with the response's, by `id`. */
  const swap = (source: Document): Element[] => {
    const regions: Element[] = [];
    for (const region of Array.from(doc.querySelectorAll(SWAP_SELECTOR))) {
      const next = source.getElementById(region.id);
      if (!next) continue;
      const adopted = doc.adoptNode(next);
      region.replaceWith(adopted);
      regions.push(adopted);
    }
    if (source.title) doc.title = source.title;
    onSwap?.(regions, source);
    return regions;
  };

  /**
   * Post the form the browser would have, for real, past this listener: the
   * floor every failure falls through to. A submit button is not a field, so
   * the one that was pressed travels as a hidden input — `submit()` sends no
   * submitter of its own.
   */
  const postForReal = (
    form: HTMLFormElement,
    submitter: HTMLElement | null,
  ): void => {
    const name = submitter?.getAttribute("name");
    if (name && submitter && "value" in submitter) {
      const carried = doc.createElement("input");
      carried.type = "hidden";
      carried.name = name;
      carried.value = String((submitter as HTMLButtonElement).value);
      form.append(carried);
    }
    HTMLFormElement.prototype.submit.call(form);
  };

  const post = async (
    form: HTMLFormElement,
    submitter: HTMLElement | null,
    action: string,
  ): Promise<void> => {
    form.setAttribute(LOADING_ATTR, "");
    try {
      const fields = new FormData(form);
      const name = submitter?.getAttribute("name");
      if (name && submitter && "value" in submitter) {
        fields.append(name, String((submitter as HTMLButtonElement).value));
      }
      const multipart = form.enctype === "multipart/form-data";
      const response = await request(action, {
        method: "POST",
        credentials: "same-origin",
        headers: { Accept: "text/html" },
        body: multipart
          ? fields
          : new URLSearchParams(
              fields as unknown as Record<string, string>,
            ),
      });

      const landed = new URL(response.url || action, view.location.href);
      const samePage = landed.pathname === view.location.pathname;

      // A redirect to another page: the server sent the reader somewhere new.
      if (response.redirected && !samePage) return navigate(landed.href);

      const source = new DOMParser().parseFromString(
        await response.text(),
        "text/html",
      );
      const found = source.querySelector<HTMLDialogElement>(DIALOG_SELECTOR);

      // Rendered rather than redirected — a 422 with the dialog and its errors
      // — at the post's own path. Shown in place, at the address the reader
      // is already on, which still renders the page behind it.
      if (!response.redirected) {
        if (!found) return postForReal(form, submitter);
        found.remove();
        dropDialogOf(form);
        swap(source);
        adopt(found, source, view.location.href, "replace");
        return;
      }

      if (!response.ok) return postForReal(form, submitter);

      // Lifted out before the swap: the response's dialog is rendered inside
      // the page's content, and would otherwise arrive with a region as an
      // open, unpromoted panel in the flow of the page.
      found?.remove();
      dropDialogOf(form);
      swap(source);
      if (found) {
        adopt(found, source, landed.href, "replace");
      } else {
        view.history.replaceState(null, "", landed.href);
      }
    } catch {
      postForReal(form, submitter);
    } finally {
      form.removeAttribute(LOADING_ATTR);
    }
  };

  const onSubmit = (event: SubmitEvent): void => {
    if (event.defaultPrevented) return;
    const form = event.target as HTMLFormElement | null;
    if (!form?.matches?.(FORM_SELECTOR)) return;
    if (form.method.toLowerCase() !== "post") return;
    if (form.hasAttribute("target")) return;

    const submitter = (event.submitter as HTMLElement | null) ?? null;

    // A confirm that has not been answered yet is `wireConfirmForms`'s to
    // stop, whichever listener the document happens to call first.
    const gated =
      form.dataset.confirm !== undefined ||
      submitter?.dataset?.confirm !== undefined;
    if (gated && form.dataset.confirmed !== "true") return;

    const action = new URL(
      submitter?.getAttribute("formaction") || form.action,
      view.location.href,
    );
    if (action.origin !== view.location.origin) return;

    event.preventDefault();
    // One post at a time: a second press while the first is in flight would
    // post the same thing twice.
    if (form.hasAttribute(LOADING_ATTR)) return;
    void post(form, submitter, action.href);
  };

  const onPopState = (): void => {
    if (current) {
      // Back off our entry — or forward past it onto another one.
      if (state()?.bdLink !== current.href) current.close(true);
      return;
    }
    // Forward *into* a dialog route after closing it. The server renders that
    // URL correctly and there is nothing here to reconstruct.
    if (state()?.bdLink) view.location.reload();
  };

  doc.addEventListener("click", onClick as EventListener);
  doc.addEventListener("submit", onSubmit as EventListener);
  view.addEventListener("popstate", onPopState);

  return () => {
    doc.removeEventListener("click", onClick as EventListener);
    doc.removeEventListener("submit", onSubmit as EventListener);
    view.removeEventListener("popstate", onPopState);
    current?.close(true);
  };
}
