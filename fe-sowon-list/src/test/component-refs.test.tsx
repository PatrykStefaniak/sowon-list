import { createRef } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Button } from "@/components/common/button";
import { Input } from "@/components/common/input";
import { Checkbox } from "@/components/common/checkbox";
import { Slider } from "@/components/common/slider";

afterEach(cleanup);
describe("React ref props", () => {
  it("exposes native and Radix control elements through object and callback refs", () => {
    const input = createRef<HTMLInputElement>();
    const checkbox = createRef<HTMLButtonElement>();
    const slider = createRef<HTMLSpanElement>();
    const button = createRef<HTMLButtonElement>();
    render(
      <>
        <Input ref={input} aria-label="Game" />
        <Button
          ref={(node) => {
            button.current = node;
          }}
        >
          Search
        </Button>
        <Checkbox ref={checkbox} aria-label="Select" />
        <Slider ref={slider} aria-label="Discount" />
      </>,
    );
    expect(input.current).toBe(screen.getByRole("textbox", { name: "Game" }));
    expect(button.current).toBe(screen.getByRole("button", { name: "Search" }));
    expect(checkbox.current).toBe(screen.getByRole("checkbox", { name: "Select" }));
    expect(slider.current).toContainElement(screen.getByRole("slider"));
    input.current?.focus();
    expect(input.current).toHaveFocus();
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
