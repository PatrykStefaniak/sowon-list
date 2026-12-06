import { rootRouteId } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";

import { searchUiSlice } from "@/stores/search-ui-slice";
import { getRouter } from "@/router";

// Match routes without running loaders or rendering: loaders may need a server or
// network the test run lacks, and jsdom never loads the stylesheets React waits on.
describe("App routing", () => {
  it("matches a page for / instead of falling back to not found", () => {
    const router = getRouter();

    const matches = router.matchRoutes("/");

    expect(matches.at(-1)?.routeId).not.toBe(rootRouteId);
  });

  it("isolates Redux changes to the router that received them", () => {
    const first = getRouter().options.context.store;
    const second = getRouter().options.context.store;

    first.dispatch(searchUiSlice.actions.dealToggled({ identity: "search", id: "first" }));

    expect(first.getState().searchUi.selectedIds).toEqual(["first"]);
    expect(second.getState().searchUi.selectedIds).toEqual([]);
  });
});
