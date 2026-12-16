import { createRef } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Slider } from "./slider";

afterEach(cleanup);

describe("Slider", () => {
  it("forwards its ref to the slider root", () => {
    const ref = createRef<HTMLSpanElement>();
    render(<Slider ref={ref} aria-label="Discount" />);
    expect(ref.current).toContainElement(screen.getByRole("slider"));
  });
});
