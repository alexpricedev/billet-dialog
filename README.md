# @alexpricedev/billet-dialog

Accessible dialogs for the server-rendered web. Two things, one stylesheet:

1. **Confirm prompts** for destructive actions, gating `<form>` submissions as progressive enhancement — no JavaScript, and the form still posts.
2. **Content dialogs** your own templates render as HTML, promoted to real modals on load — no JavaScript, and they render as a bordered panel in flow.

On top of the second, optionally: **dialog routes** — a link to a URL that renders a dialog opens it *over* the page it was pressed on, rather than loading that page. See [Dialog routes](#dialog-routes).

Native `<dialog>`, zero dependencies, scoped CSS tokens. Framework-agnostic — designed to drop into Billet but works anywhere.

## Copy this to your coding agent

Paste this into your agent (Claude Code, Cursor, etc.):

```text
Install and wire up @alexpricedev/billet-dialog in this repo.

1. Read the package README first:
   node_modules/@alexpricedev/billet-dialog/README.md
   (or https://github.com/alexpricedev/billet-dialog#readme).
   Follow its "Wire up in 3 steps" section. Adapt snippets to this
   repo's template / client-entry signatures where they differ —
   don't paste blindly.

2. If this repo has a CLAUDE.md or AGENTS.md, read it and respect its
   conventions (filenames, lint rules, where tests go). Those override
   anything generic in the package README.

3. Find every destructive action in the app — delete, revoke, cancel,
   remove, "reset all", anything irreversible or anything that breaks
   a link already shared. List them before you edit. Gate each one by
   adding data-confirm attributes to its form, per README step 3.

4. Keep the no-JS fallback intact. The form must still post normally
   when the dialog never loads. Do not convert forms to fetch/XHR,
   and do not move the guard into a click handler on the button.

5. If the app already renders its own modals, move them onto the
   package's markup contract — see "Content dialogs". Use dialogAttrs()
   and BD rather than spelling the attributes and class names out.
   Delete the app's own dialog behaviour and CSS once it does; two
   dialog systems in one page is the thing this package exists to end.

6. Apply the README's Theming block: map this repo's existing
   --color-* / --font-* (or equivalent) tokens to --bd-* on
   [data-bd-root]. Otherwise the dialog ships in the package's default
   dark look instead of matching the site.

7. Verify with the repo's check/test commands, plus the /browse skill
   (or equivalent headless browser tool), for at least one gated
   action: click destructive button → dialog appears → Cancel leaves
   the record intact → click again → Confirm actually performs it.
   Check the server-rendered page still has the plain form in its
   HTML. Do not scaffold a new browser-test harness — use whatever's
   already wired in.

8. Open a PR.
   - Title: "Confirm before destructive actions" — but check
     `git log` first and adapt to the repo's commit convention if it
     uses one (e.g. conventional commits → `feat(dialog): confirm
     before destructive actions`). Commit conventions usually live in
     history, not in CLAUDE.md.
   - Body: the list of actions you gated + the verification steps you
     performed.
   - Screenshot: `gh pr create --body` can't embed local images.
     Capture the dialog with the browser tool and attach it as a
     follow-up PR comment (`gh pr comment <n> --body-file …`) or via
     the GitHub web UI.

Out of scope: replacing native window.confirm() calls in admin-only
tooling, toast/undo patterns, and any redesign of the actions
themselves.
```

## For AI agents

- **Package**: `@alexpricedev/billet-dialog`
- **Install**: `bun add @alexpricedev/billet-dialog`
- **Peer deps**: none
- **Bundle side effects**: none on import. Appends one `<dialog data-bd-root>` to `<body>` on first `Dialog.confirm()` / `Dialog.wireForms()` / `createDialog()`
- **Server runtime**: none — this is a client-only package. Your server renders the markup; nothing here runs there
- **Wiring**: 3 client steps — see [Wire up in 3 steps](#wire-up-in-3-steps)
- **Verify install**: `bun test` in the consumer should still pass; `document.querySelector('[data-bd-root]')` returns a node after the first prompt

## Install

```bash
bun add @alexpricedev/billet-dialog
# or: npm install / pnpm add / yarn add
```

## Wire up in 3 steps

### 1. Import the CSS once

In your global stylesheet (e.g. `src/client/style.css`):

```css
@import "@alexpricedev/billet-dialog/styles.css";
```

Or in your client entry, if your bundler handles CSS imports from JS:

```ts
import "@alexpricedev/billet-dialog/styles.css";
```

### 2. Turn on form gating, and upgrade server-rendered dialogs

Once, in your client entry:

```ts
import { Dialog, upgradeDialogs } from "@alexpricedev/billet-dialog";

Dialog.wireForms();
upgradeDialogs();
```

`wireForms` attaches one delegated `submit` listener to `document`. Every form carrying a `data-confirm` attribute is gated; every other form is untouched.

`upgradeDialogs` promotes every `<dialog data-bd-root open>` already in the page. It is a no-op on a page that has none, so it belongs in the entry rather than behind a route check.

Both return a function that undoes them, for page-scoped setups:

```ts
let teardown: Array<() => void> = [];

export function init() {
  teardown = [Dialog.wireForms(), upgradeDialogs()];
}

export function cleanup() {
  for (const undo of teardown) undo();
  teardown = [];
  Dialog.destroy();
}
```

### 3. Mark the destructive forms

Server-render the form exactly as before, plus the attributes:

```html
<form method="post" action="/lists/abc/delete"
      data-confirm="Deleting this list is permanent, and its link will stop working for anyone you've shared it with."
      data-confirm-title="Delete this list?"
      data-confirm-label="Delete list">
  <button type="submit">Delete</button>
</form>
```

Without JavaScript the form posts on the first click, exactly as it did before. With JavaScript the submit is held, the dialog opens, and the form only posts if the user confirms.

## Form attributes

Put them on the `<form>`, or on a single submit `<button>` inside it.

| Attribute | Required | Effect |
|---|---|---|
| `data-confirm` | yes | The message, and the opt-in. A submission with it on neither the form nor the button pressed is never gated. |
| `data-confirm-title` | no | Heading. Falls back to `defaultTitle`, then `"Are you sure?"`. |
| `data-confirm-label` | no | Confirm button label. Falls back to `defaultConfirmLabel`, then `"Confirm"`. |
| `data-confirm-danger` | no | Set to `"false"` to drop the destructive colour. Anything else (including absent) keeps it. |
| `data-confirmed` | — | Set by the library for the duration of the approved resubmit and removed straight after. Do not set it yourself. |

### Gating one button, not the form

A table of rows is often one form with one Save, so nothing typed is lost, and a trash on every row submitting that same form with its own `name`/`value`. Gating the *form* there would gate Save as well. Put the attributes on the button instead:

```html
<form method="post" action="/work/save">
  <input name="rate" value="23">
  <button type="submit" name="remove" value="line-3"
          data-confirm="The line goes, and nothing else on this form is saved."
          data-confirm-title="Remove this line?"
          data-confirm-label="Remove">Remove</button>
  <button type="submit">Save</button>
</form>
```

The approved resubmit goes through `requestSubmit(submitter)`, so the button's `name`/`value` are still in the payload — without that, "remove this row" would silently post as "save".

A button's attributes win over the form's. A form-level `data-confirm` with one button opting *out* of it is not expressible, deliberately: a form whose Save is gated and whose Delete is not is a bug.

## Prompting directly

For a destructive action that isn't a form submit:

```ts
import { Dialog } from "@alexpricedev/billet-dialog";

const ok = await Dialog.confirm({
  title: "Revoke this invite?",
  message: "The link stops working immediately.",
  confirmLabel: "Revoke",
  danger: true,
});

if (ok) await revoke();
```

`Dialog` is a shared, lazily-built instance — the common case of one dialog per app. Nothing touches the DOM until the first prompt.

## Content dialogs

A confirm is one shape of dialog. The other is a panel your own template renders — a form, a table, a chooser — and that one cannot be built from a JavaScript API without losing the thing that makes it work without JavaScript.

So the package does not render it. **You** render it, as a `<dialog open>` carrying the attributes below, and `upgradeDialogs()` promotes it on load.

```html
<dialog open
        id="add-product"
        data-bd-root
        data-bd-size="lg"
        data-bd-close-href="/library"
        aria-labelledby="add-product-title">
  <div class="bd-header">
    <div class="bd-heading">
      <span class="bd-eyebrow">Library</span>
      <h2 class="bd-title" id="add-product-title">Add products</h2>
      <p class="bd-description">Three ways in. Pick one.</p>
    </div>
    <a class="bd-close" href="/library">
      <svg aria-hidden="true" …></svg>
      <span class="bd-sr-only">Close</span>
    </a>
  </div>
  <div class="bd-body">…</div>
  <div class="bd-footer">…</div>
</dialog>
```

### Dialog attributes

| Attribute | Required | Effect |
|---|---|---|
| `data-bd-root` | yes | The opt-in, and the element every CSS token is declared on. A dialog without it is upgraded by nothing and styled by nothing. |
| `data-bd-size` | no | `sm` \| `md` \| `lg` \| `xl`. Caps the width of the *promoted* dialog; in flow the container decides. Defaults to `md`. |
| `data-bd-close-href` | no | Where dismissing goes. Omit it and Escape and the backdrop do nothing — the dialog is the page's content, not an overlay on it. |
| `data-bd-no-overlay-close` | no | Backdrop clicks ignored. Escape still dismisses. |

`data-bd-close-href` is the whole no-JS story. Your close control is a real `<a>` pointing at the same URL, so a reader with no JavaScript dismisses the panel by following a link. Once `upgradeDialogs()` has run, Escape and the backdrop go to that URL too.

**And it knows the difference between the two kinds of URL.** `/library?add=1` closing to `/library` is the *same document*: the parameter is dropped with `history.replaceState` and nothing reloads, because reloading the page already on screen to hide an overlay costs a round trip for nothing. `/team/invites/new` closing to `/team` is a different document, so it navigates, with the dialog held open until the new page lands rather than flashing the old one underneath.

### Don't spell the contract out by hand

`dialogAttrs()` and `BD` are the contract as values, so a rename in this package is a type error in yours rather than a dialog that silently renders as an unstyled block:

```tsx
import { BD, dialogAttrs } from "@alexpricedev/billet-dialog";

<dialog open {...dialogAttrs({ size: "lg", closeHref: "/library" })}>
  <div className={BD.header}>
    <div className={BD.heading}>
      <h2 className={BD.title} id={titleId}>{title}</h2>
    </div>
  </div>
  <div className={BD.body}>{children}</div>
</dialog>
```

`dialogAttrs()` returns the attributes only. `open` is yours to add, because only you know whether this render is an open one.

### The two states, and why the second is not a bug

```
[data-bd-root]:modal              showModal() ran. Top layer, ::backdrop, the
                                  browser's focus trap, Escape, inert page.
[data-bd-root][open]:not(:modal)  The open attribute alone. Renders in flow as
                                  a bordered panel.
```

The second is what a server render leaves behind until `upgradeDialogs()` runs — and forever, on a page that ships no JavaScript. It is styled deliberately, and it is the reason a server template can render a dialog at all.

### `.bd-close` carries no visual style

Layout only (`flex-shrink`, `margin-inline-start`). A host with a button system puts its own classes on that control alongside `bd-close`, and two single-class rules are settled by stylesheet import order rather than specificity — so a visual default here would silently win or lose depending on where you put the `@import`. The confirm prompt this package builds has no close button, so nothing needs one.

## Dialog routes

A *modal route* is a URL whose only job is to render a page with one dialog open — `/projects/7/spaces/room/3` is the project overview plus the space details. Following it is a full navigation, so the page behind the dialog is re-fetched, re-rendered and scrolled to the top before the dialog appears, and dismissing it costs a second load back. From a card halfway down a grid, the whole page jumps twice for an overlay.

`wireDialogLinks()` fetches that URL instead, lifts the dialog out of the response, shows it over what is already on screen, and puts the URL in the address bar. Back, Escape and the close link all return to the page underneath with its scroll position untouched, because it never went anywhere.

```ts
import { wireDialogLinks } from "@alexpricedev/billet-dialog";

wireDialogLinks();
```

```html
<a href="/projects/7/spaces/room/3" data-bd-link>Details</a>
```

`data-bd-link` is the opt-in, and it has to be: nothing can be known about a URL without fetching it, so the host declares which of its links are dialog routes.

A fragment on the href is fine and is often wanted — `/library?add=1#add-product` is what scrolls the in-flow panel into view on a page with no JavaScript. It is kept in the address bar and ignored when deciding whether the response landed where it was asked to.

### Every failure path is the plain navigation

A non-ok response, a redirect that landed somewhere else, a body with no `dialog[data-bd-root][open]` in it, a fetch that threw — each one falls through to `location.assign(href)`. This can only ever be faster than following the link, never a dead end. The same holds for the link itself: it stays a real link to a real URL that really renders the dialog server-side, so a page with no JavaScript, a middle click, a Cmd-click, a `target`, a `download` and a cross-origin `href` are all handed straight back to the browser.

### The `onAdopt` seam

The package does **not** execute `<script>` from the fetched document, and will not — adopting markup is safe, running code is the host's decision. `onAdopt` is where you re-run whatever the dialog's content needs:

```ts
wireDialogLinks({
  onAdopt: (dialog, source) => {
    initFormPending(dialog);
    initializePage(document.body.dataset.page);
  },
});
```

It is called with the dialog already in the document and before the promotion, so a `querySelector` from the host's own island finds it. Two consequences worth planning for:

- **A page island must be safe to run twice.** It is about to run a second time, over a document that already has its first wiring on it. Guard anything that binds.
- **The page behind the dialog is not re-rendered.** A dialog opened, closed and reopened shows a freshly fetched dialog over stale page content. That is correct when the dialog is the only thing that changes, and it is the common case because saving redirects. If your route's dialog can change the page behind it, reload on dismissal rather than relying on this.

### History

Opening `pushState`s the dialog's URL, because the dialog is a place and Back is how a reader expects to leave one. Dismissing removes the node, restores the title and winds history back — but only if that entry is still on top, so a dismissal driven *by* Back does not overshoot. Going Forward into a dialog route with nothing on screen reloads: the server renders that URL correctly, and there is nothing here to reconstruct.

### `data-bd-loading`

Set on the link while its page is in flight and removed when it lands. A styling hook; this package draws nothing with it. A form posted in place (below) carries it too, for the length of its post.

### Forms posted in place

A dialog's form posts, and the server answers with a redirect — back to the page, or on to a second dialog over it (`?add=structure` posts and lands on `?add=rooms&area=9`). Followed for real, that is the same full load the links avoid: the page is re-rendered and the reader is thrown back to the top of it.

`wireDialogLinks()` handles that too, for a form that opts in:

```html
<main id="main" data-bd-swap>
  …the page…
  <dialog open data-bd-root data-bd-close-href="/projects/7">
    <form method="post" action="/projects/7/structures" data-bd-form>…</form>
  </dialog>
</main>
```

The form posts with `fetch` and follows the redirect. When the answer is **the page already on screen** — same pathname — every `[data-bd-swap][id]` region on the page is replaced with the response's region of the same `id` (the new row, the flash message), the dialog the form was in goes, and the response's dialog, if it has one, is shown over the page in its place. The scroll position never moves.

- **A redirect to another page** is followed with `location.assign`, as the browser would have.
- **A response rendered rather than redirected** — a 422 with the dialog and its errors — is shown in place at the address the reader is already on.
- **Anything else** — a failed fetch, an error with no dialog in it — re-posts the form for real with `form.submit()`, carrying the pressed button's name and value. The floor is the plain post.
- **A form gated by `data-confirm`** is left to the confirm until it has been answered.
- Only `method="post"` forms on the page's own origin, with no `target`, are taken.

`onSwap(regions, source)` is the seam for the regions, as `onAdopt` is for the dialog: re-run whatever the new markup needs. It is called after the swap and before any dialog is adopted.

The dialog the answer opens **replaces** the history entry rather than pushing one: the post already took the reader somewhere. Dismissing it puts its close href in the address bar in place of its own — or navigates, if the close href is a different page.

The dialog the form was in is let go of without being dismissed, so a server-rendered one does not navigate to its close href on the way out.

## Multiple instances

`createDialog()` returns an independent confirm instance with its own element and its own ARIA ids. Reach for it when you need two at once, or one inside an iframe:

```ts
import { createDialog, wireConfirmForms } from "@alexpricedev/billet-dialog";

const frame = document.querySelector("iframe")!.contentDocument!;
const dialog = createDialog({ container: frame.body });
const unwire = wireConfirmForms(dialog, { root: frame });
```

`upgradeDialogs(root)` takes the same treatment — pass the iframe's document, or any subtree.

## Theming

Every value is a token declared on `[data-bd-root]`. Re-declare the ones you care about — on `[data-bd-root]`, or on any ancestor, since custom properties inherit:

```css
[data-bd-root] {
  --bd-surface: var(--color-ground);
  --bd-border: var(--color-edge);
  --bd-fg: var(--color-bone);
  --bd-muted: var(--color-text-secondary);
  --bd-eyebrow: var(--color-text-secondary);
  --bd-accent: var(--color-primary);
  --bd-accent-hover: var(--color-primary-hover);
  --bd-accent-fg: var(--color-on-primary);
  --bd-danger: var(--color-danger);
  --bd-danger-fg: var(--color-void);
  --bd-font: var(--font-body);
  --bd-radius: var(--radius);
  --bd-radius-sm: var(--radius-sm);
  --bd-shadow: var(--shadow);
}
```

Every value in the stylesheet is a token. That is the contract: a host should be able to make this dialog match the rest of its app by re-declaring tokens and writing **no selectors of its own**. If you find yourself adding a rule in your app to match your design system, that is a missing token here — open an issue rather than starting a second stylesheet.

### Colour

| Token | Default | What it colours |
|---|---|---|
| `--bd-surface` | `#121114` | Panel background |
| `--bd-border` | `#2c2934` | Panel border, cancel button border |
| `--bd-fg` | `#ece9e2` | Title, cancel button on hover |
| `--bd-muted` | `#b5b0ba` | Description, cancel button at rest |
| `--bd-eyebrow` | `#b5b0ba` | The line above the title |
| `--bd-accent` / `-hover` / `-fg` | `#e5b35b` / `#f0c87e` / `#0c0b0e` | Confirm button, non-danger |
| `--bd-danger` / `-hover` / `-fg` | `#f0776b` / `#f39288` / `#0c0b0e` | Confirm button, danger |
| `--bd-scrim` | `rgba(0,0,0,0.7)` | `::backdrop` |

### Typography

| Token | Default |
|---|---|
| `--bd-font` | system stack — everything, unless overridden below |
| `--bd-title-font` / `-size` / `-weight` / `-leading` / `-tracking` | `var(--bd-font)` / `1.25rem` / `600` / `1.3` / `normal` |
| `--bd-description-size` / `-leading` | `0.9375rem` / `1.5` |
| `--bd-eyebrow-size` / `-weight` / `-tracking` | `0.75rem` / `600` / `0.06em` |

### Form

| Token | Default |
|---|---|
| `--bd-radius` | `14px` — the panel |
| `--bd-shadow` | `0 12px 40px rgba(0,0,0,0.4)` — the promoted panel only |
| `--bd-border-width` | `1px` |
| `--bd-max-w-sm` … `-xl` | `26rem` / `32rem` / `44rem` / `68rem` — the four `data-bd-size` caps |
| `--bd-viewport-inset` / `-block` | `1.25rem` / `2rem` — space kept clear around the promoted dialog |

### Spacing

| Token | Default | Where |
|---|---|---|
| `--bd-pad` | `1.75rem` | Inline padding everywhere, block padding at the panel's outer edges |
| `--bd-header-gap` | `1rem` | Heading block → close control |
| `--bd-heading-gap` | `0.25rem` | Eyebrow → title → description |
| `--bd-header-pad-bottom` | `1rem` | Under the header. Dropped to zero when the footer follows directly |
| `--bd-body-inset` | `0.75rem` | Above the body, inside its scroll box |
| `--bd-footer-pad-top` | `1.25rem` | Above the footer |
| `--bd-gap` | `0.5rem` | Between the footer's controls |
| `--bd-flow-margin` | `1.5rem` | Around the in-flow panel, which has no backdrop to separate it |

### The entry transition

How the promoted dialog arrives over the page. Read only inside `@media (prefers-reduced-motion: no-preference)`, so reduced motion gets the instant appearance and there is nothing to un-do. The in-flow panel is never animated — it is page content, and page content does not animate on load.

| Token | Default |
|---|---|
| `--bd-enter-duration` | `180ms` |
| `--bd-enter-ease` | `cubic-bezier(0.2, 0, 0.1, 1)` |
| `--bd-enter-from-y` | `8px` — how far below its resting place the panel starts |
| `--bd-enter-from-scale` | `0.98` |

It is built on `@starting-style` and `transition-behavior: allow-discrete`, both Baseline 2024. An engine without them gets the instant appearance, which is what every version before this one did, so there is no fallback to write.

### The confirm prompt's buttons

| Token | Default |
|---|---|
| `--bd-btn-font` / `-size` / `-weight` | `var(--bd-font)` / `14px` / `600` |
| `--bd-btn-radius` / `-pad` / `-border-width` | `8px` / `8px 16px` / `1px` |
| `--bd-btn-min-height` | `auto` — set it when your buttons are a fixed control height rather than padding |
| `--bd-btn-duration` | `150ms` |

The stylesheet has no `:root` token rules and no bare element selectors. Both confirm buttons carry their own base styles, so a host app's global `button` rule neither leaks in nor gets fought.

The one selector that reaches outside the dialog is the scroll lock, `:root:has([data-bd-root]:modal)`. `showModal()` makes the page inert but does not stop it scrolling, so a wheel over the backdrop slides the document under the scrim. The rule is gated on one of our dialogs being modal, so it can do nothing to a page that is not showing one.

## API reference

### `Dialog.confirm(opts): Promise<boolean>`

Prompt through the shared instance, building it if needed. Resolves `true` only when the confirm button is clicked. Cancel, Escape, and a backdrop click all resolve `false`.

### `Dialog.wireForms(opts?): () => void`

Gate `[data-confirm]` forms through the shared instance. Returns the unwire function.

### `upgradeDialogs(root?): () => void`

Promote every `<dialog data-bd-root open>` under `root` (default `document`) and wire its `data-bd-close-href`. Returns a function that unbinds the listeners and closes what it promoted.

`root` may be the dialog itself, which is the natural call from a framework component that has just rendered one and holds the ref — `querySelectorAll` does not match the node it is called on, so that case is handled explicitly.

### `wireDialogLinks(opts?): () => void`

Open `<a data-bd-link>` as a dialog over the current page instead of navigating. `opts.onAdopt(dialog, source)` runs after the dialog is in the document and before it is promoted; `opts.fetch` overrides `globalThis.fetch`, for tests. Returns a cleanup that removes both listeners and tears down any dialog still on screen. Every failure falls through to `location.assign(href)`.

### `dialogAttrs(opts?): Record<string, string>`

The attributes for a server-rendered dialog. `opts.size`, `opts.closeHref`, `opts.disableOverlayClose`.

### `BD`

The class names the stylesheet owns, as a frozen map. `DIALOG_SIZES` is the matching list of sizes.

### `activateDialog(dialog, opts): () => void`

The promotion and dismissal wiring on its own, for a framework component that manages `open` itself. `opts.dismiss` (required), `opts.disableOverlayClose`, `opts.closeOnDismiss`. Returns a cleanup that unbinds and closes — which is what hands focus back.

### `Dialog.init(config?)` / `Dialog.current()` / `Dialog.destroy()`

Manage the shared confirm instance. `init` replaces an existing one, resolving any pending prompt `false`.

### `createDialog(config?): DialogInstance`

An independent confirm instance. `config.container` (default `document.body`) is where it mounts. `config.texts` overrides the default `title` / `confirmLabel` / `cancelLabel`.

### `wireConfirmForms(dialog, opts?): () => void`

Gate `[data-confirm]` forms through a specific instance. `opts.root` (default `document`) scopes the delegation; `opts.defaultTitle`, `opts.defaultConfirmLabel`, and `opts.cancelLabel` set per-wiring fallback copy.

### `instance.confirm(opts)` / `instance.isOpen()` / `instance.element` / `instance.destroy()`

Per-instance equivalents. `element` is the `<dialog>`. `confirm` on a destroyed instance rejects.

### `ConfirmOptions`

| Field | Type | Notes |
|---|---|---|
| `title` | `string` | Required. Empty string falls back to the instance's text. |
| `message` | `string?` | Omitted entirely when absent — the element is hidden, not blank. |
| `confirmLabel` | `string?` | Defaults to the instance's text. |
| `cancelLabel` | `string?` | Defaults to the instance's text. |
| `danger` | `boolean?` | Destructive colour on the confirm button. |

## Accessibility

- The confirm prompt is `role="alertdialog"` with `aria-modal="true"`, wired to its title and message through `aria-labelledby` / `aria-describedby`. Each instance gets unique ids.
- A content dialog is left as the implicit `dialog` role; label it yourself with `aria-labelledby` pointing at your `.bd-title` and nothing else, so the eyebrow stays out of the accessible name.
- The focus trap, Escape, the inert page behind and the top layer are the browser's, from `showModal()` — not a hand-rolled Tab cycle.
- Focus starts on **Cancel**, never on the destructive choice — a stray Enter must not destroy anything.
- Focus returns to the triggering element on close.
- `claimAutofocus` re-claims an `autofocus` field after the browser's fragment scroll steals it, which is what a dialog reached by `#id` would otherwise suffer.

## Common pitfalls

- **Moving the guard to the button's click handler** breaks the no-JS fallback and misses Enter-to-submit. Gate the form's `submit` event, which is what this package does.
- **Converting the form to `fetch`** also breaks the fallback. Leave the form a form.
- **Rendering a content dialog without `open`** leaves it hidden with nothing to promote. `upgradeDialogs()` only looks at `[open]`.
- **Keeping your own modal CSS as well.** Two stylesheets styling one dialog is settled by import order, which nobody reads. Delete yours.
- **Assigning `document.body.innerHTML` after the dialog mounts** wipes it out from under the instance. Append instead.
- **An island that double-binds inside an adopted dialog.** `onAdopt` re-runs the host's wiring over a document that already has some; anything that adds a listener needs a guard. See "Dialog routes".
- **Two copies of the package at different versions** each mount their own element. Dedupe your lockfile.

## Verifying the install

```ts
Dialog.wireForms();
document.querySelector("[data-bd-root]"); // → <dialog data-bd-root …>
```

In a browser: click a gated button, confirm the dialog appears with focus on Cancel, press Escape, and check the record still exists. For a content dialog, load its URL with JavaScript disabled and check the panel renders in flow with a working close link.

## Development

```bash
bun install
bun run check   # tsc --noEmit && bun test
bun run build   # dist/index.js + .d.ts + styles.css
```

`dist/` is committed, not gitignored. It is what makes a git dependency
(`github:alexpricedev/billet-dialog#<sha>`) install and work without a build
step on the consumer's side — Bun blocks lifecycle scripts by default, and a
`prepare` that shells out to `tsc` would need this package's devDependencies,
which a dependency install does not get. **Run `bun run build` and commit the
result in the same commit as any `src/` change**, or a consumer pinned to that
SHA gets stale code.

## License

MIT
