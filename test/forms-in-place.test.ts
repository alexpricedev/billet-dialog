import { afterEach, beforeEach, describe, expect, mock, test } from "bun:test";
import { wireDialogLinks } from "../src/links";
import { upgradeDialogs } from "../src/upgrade";

/**
 * A dialog's form, posted in place: `<form data-bd-form>` fetches its post,
 * follows the redirect, and when that lands on the page already on screen
 * swaps the page's `[data-bd-swap]` regions and shows the next dialog over it.
 *
 * happy-dom does not navigate, so `location.assign` and `form.submit()` are
 * stubbed and asserted on — the two floors every other answer falls through to.
 */

const page = (body: string, title = "Overview") =>
  `<!doctype html><html><head><title>${title}</title></head><body>${body}</body></html>`;

/** The page as the server renders it with the structure dialog open. */
const STRUCTURE_PAGE = `
  <main id="main" data-bd-swap>
    <p id="rows">Existing house</p>
    <dialog id="structure" open data-bd-root data-bd-close-href="/projects/7">
      <a class="bd-close" href="/projects/7">×</a>
      <form id="f" data-bd-form method="post" action="/projects/7/structures">
        <input name="name" value="Loft" />
        <button id="go" type="submit" name="kind" value="loft">Add structure</button>
      </form>
    </dialog>
  </main>`;

/** What the redirect lands on: the page with the new row and the rooms dialog. */
const ROOMS_PAGE = page(
  `<main id="main" data-bd-swap>
    <p id="rows">Existing house, Loft</p>
    <dialog id="rooms" open data-bd-root data-bd-close-href="/projects/7">
      <a class="bd-close" href="/projects/7">×</a>
      <p>Which rooms are in the Loft?</p>
    </dialog>
  </main>`,
  "Add rooms",
);

const response = (
  body: string,
  {
    ok = true,
    redirected = true,
    url = "https://example.test/projects/7?add=rooms&area=9",
  }: { ok?: boolean; redirected?: boolean; url?: string } = {},
) =>
  ({
    ok,
    redirected,
    url,
    text: () => Promise.resolve(body),
  }) as unknown as Response;

let assigned: string[] = [];
let submitted: HTMLFormElement[] = [];
const realSubmit = HTMLFormElement.prototype.submit;
let cleanups: (() => void)[] = [];

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const url = () => window.location.pathname + window.location.search;

/** Render the page, promote its dialog as a page load would, and wire forms. */
const load = (
  fetch: (input: string, init: RequestInit) => Promise<Response>,
  onSwap?: (regions: Element[], source: Document) => void,
) => {
  document.body.innerHTML = STRUCTURE_PAGE;
  cleanups.push(upgradeDialogs());
  cleanups.push(
    wireDialogLinks({
      fetch: fetch as unknown as typeof globalThis.fetch,
      onSwap,
    }),
  );
};

/** What pressing the submit button does: a cancelable submit with its submitter. */
const press = (id = "go"): Event => {
  const button = document.getElementById(id) as HTMLButtonElement;
  const form = button.form as HTMLFormElement;
  const event = new Event("submit", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "submitter", { value: button });
  form.dispatchEvent(event);
  return event;
};

beforeEach(() => {
  assigned = [];
  submitted = [];
  window.history.replaceState(null, "", "/projects/7?add=structure");
  Object.defineProperty(window.location, "assign", {
    configurable: true,
    writable: true,
    value: (href: string) => assigned.push(href),
  });
  HTMLFormElement.prototype.submit = function (this: HTMLFormElement) {
    submitted.push(this);
  };
});

afterEach(() => {
  for (const cleanup of cleanups) cleanup();
  cleanups = [];
  HTMLFormElement.prototype.submit = realSubmit;
  document.body.innerHTML = "";
  document.title = "";
  window.history.replaceState(null, "", "/projects/7");
});

describe("a form posted in place", () => {
  test("lands on the next dialog over the same page, with the page's regions swapped", async () => {
    const fetch = mock((_input: string, _init: RequestInit) =>
      Promise.resolve(response(ROOMS_PAGE)),
    );
    const swapped: Element[][] = [];
    load(fetch, (regions) => swapped.push(regions));

    const event = press();
    await settle();

    expect(event.defaultPrevented).toBe(true);
    const [input, init] = fetch.mock.calls[0] ?? [];
    expect(input).toBe("https://example.test/projects/7/structures");
    expect(init?.method).toBe("POST");
    // The pressed button's name and value ride along, as a real post's would.
    const body = new URLSearchParams(String(init?.body));
    expect(body.get("kind")).toBe("loft");
    expect(body.get("name")).toBe("Loft");

    // The page behind is the response's, in place: the new row is there.
    expect(document.getElementById("rows")?.textContent).toBe(
      "Existing house, Loft",
    );
    expect(swapped).toHaveLength(1);
    expect(swapped[0]?.[0]?.id).toBe("main");

    // The first dialog went without being dismissed — no navigation — and the
    // second is over the page, outside the swapped region.
    expect(document.getElementById("structure")).toBeNull();
    const rooms = document.getElementById("rooms") as HTMLDialogElement;
    expect(rooms.parentElement).toBe(document.body);
    expect(rooms.open).toBe(true);
    expect(document.title).toBe("Add rooms");

    // The address is the redirect's, replacing the entry rather than pushing.
    expect(url()).toBe("/projects/7?add=rooms&area=9");
    expect(assigned).toEqual([]);
    expect(submitted).toEqual([]);
  });

  test("closing the dialog it opened puts the close href in place, with no navigation", async () => {
    load(() => Promise.resolve(response(ROOMS_PAGE)));
    press();
    await settle();

    const close = document.querySelector("#rooms .bd-close") as HTMLAnchorElement;
    close.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true }),
    );

    expect(document.getElementById("rooms")).toBeNull();
    expect(url()).toBe("/projects/7");
    expect(assigned).toEqual([]);
  });

  test("a redirect back to the page with no dialog closes the dialog and swaps", async () => {
    load(() =>
      Promise.resolve(
        response(
          page(`<main id="main" data-bd-swap><p id="rows">Saved</p></main>`),
          { url: "https://example.test/projects/7" },
        ),
      ),
    );
    press();
    await settle();

    expect(document.querySelector("dialog")).toBeNull();
    expect(document.getElementById("rows")?.textContent).toBe("Saved");
    expect(url()).toBe("/projects/7");
    expect(assigned).toEqual([]);
  });

  test("a redirect to another page is followed for real", async () => {
    load(() =>
      Promise.resolve(
        response(page("<p>elsewhere</p>"), {
          url: "https://example.test/login",
        }),
      ),
    );
    press();
    await settle();

    expect(assigned).toEqual(["https://example.test/login"]);
    expect(document.getElementById("rows")?.textContent).toBe("Existing house");
  });

  test("a 422 shows its dialog in place, at the address the reader is on", async () => {
    load(() =>
      Promise.resolve(
        response(
          page(`<main id="main" data-bd-swap>
            <p id="rows">Existing house</p>
            <dialog id="again" open data-bd-root data-bd-close-href="/projects/7">
              <p class="error">Choose what you're adding.</p>
            </dialog>
          </main>`),
          {
            ok: false,
            redirected: false,
            url: "https://example.test/projects/7/structures",
          },
        ),
      ),
    );
    press();
    await settle();

    expect(document.getElementById("structure")).toBeNull();
    expect(document.querySelector("#again .error")?.textContent).toBe(
      "Choose what you're adding.",
    );
    expect(url()).toBe("/projects/7?add=structure");
    expect(assigned).toEqual([]);
  });

  test("a failure re-posts the form for real, carrying the pressed button", async () => {
    load(() => Promise.reject(new Error("offline")));
    press();
    await settle();

    expect(submitted).toHaveLength(1);
    const carried = submitted[0]?.querySelector<HTMLInputElement>(
      'input[type="hidden"][name="kind"]',
    );
    expect(carried?.value).toBe("loft");
  });

  test("an error with no dialog in it re-posts for real", async () => {
    load(() =>
      Promise.resolve(
        response(page("<p>Server error</p>"), {
          ok: false,
          redirected: false,
          url: "https://example.test/projects/7/structures",
        }),
      ),
    );
    press();
    await settle();

    expect(submitted).toHaveLength(1);
  });

  test("an unanswered confirm is left to the confirm", async () => {
    const fetch = mock(() => Promise.resolve(response(ROOMS_PAGE)));
    load(fetch);
    const form = document.getElementById("f") as HTMLFormElement;
    form.dataset.confirm = "Sure?";

    const event = press();
    await settle();

    expect(fetch.mock.calls).toHaveLength(0);
    expect(event.defaultPrevented).toBe(false);
  });

  test("a form without the opt-in is the browser's", async () => {
    const fetch = mock(() => Promise.resolve(response(ROOMS_PAGE)));
    load(fetch);
    (document.getElementById("f") as HTMLFormElement).removeAttribute(
      "data-bd-form",
    );

    const event = press();
    await settle();

    expect(fetch.mock.calls).toHaveLength(0);
    expect(event.defaultPrevented).toBe(false);
  });
});
