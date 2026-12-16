import { createRef } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Button } from "./button";

afterEach(cleanup);

describe("Button", () => {
  it("forwards a callback ref to the button", () => {
    const ref = createRef<HTMLButtonElement>();
    render(
      <Button
        ref={(node) => {
          ref.current = node;
        }}
      >
        Search
      </Button>,
    );
    expect(ref.current).toBe(screen.getByRole("button", { name: "Search" }));
  });

  it("forwards a Button ref to its asChild element", () => {
    const ref = createRef<HTMLButtonElement>();
    render(
      <Button asChild ref={ref}>
        <a href="/">Home</a>
      </Button>,
    );
    expect(ref.current).toBe(screen.getByRole("link", { name: "Home" }));
  });
});
