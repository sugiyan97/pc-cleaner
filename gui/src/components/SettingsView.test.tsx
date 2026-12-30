import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { NumberField } from "./SettingsView";

it("commits a number only when it is finished, within the limits", () => {
  const onCommit = vi.fn();
  render(<NumberField label="limit" unit="days" value={90} max={3650} onCommit={onCommit} />);
  const input = screen.getByLabelText("limit");
  const enter = (value: string) => {
    fireEvent.change(input, { target: { value } });
    fireEvent.keyDown(input, { key: "Enter" });
  };

  fireEvent.change(input, { target: { value: "3" } });
  expect(onCommit).not.toHaveBeenCalled();
  for (const ignored of ["", "abc", "90"]) enter(ignored);
  expect(onCommit).not.toHaveBeenCalled();
  for (const value of ["30", "0", "99999"]) enter(value);
  expect(onCommit.mock.calls).toEqual([[30], [1], [3650]]);
});
