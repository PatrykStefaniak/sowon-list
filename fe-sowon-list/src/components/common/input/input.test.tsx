import { createRef } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Input } from "./input";

afterEach(cleanup);

describe("Input", () => {
  it("forwards its ref to the focusable input", () => {
    const ref = createRef<HTMLInputElement>();
    render(<Input ref={ref} aria-label="Game" />);
    expect(ref.current).toBe(screen.getByRole("textbox", { name: "Game" }));
    ref.current?.focus();
    expect(ref.current).toHaveFocus();
  });
});
