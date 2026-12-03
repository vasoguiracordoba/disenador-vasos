import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { expect, it } from "vitest";
import { defaultPhoneCountry } from "../../lib/contact-phone";
import { PhoneCountryPicker } from "./phone-country-picker";

it("shows the default flag, searches by country name, and updates the selected prefix", async () => {
  const user = userEvent.setup();
  function TestPicker() {
    const [country, setCountry] = useState<Parameters<typeof PhoneCountryPicker>[0]["country"]>(defaultPhoneCountry);
    return <PhoneCountryPicker country={country} onSelect={setCountry} />;
  }
  render(<TestPicker />);
  const trigger = screen.getByRole("button", { name: "País del WhatsApp: Argentina (+54)" });
  expect(trigger).toHaveTextContent(/^\+54$/);
  expect(trigger.querySelector("img")).toHaveAttribute("src", "/flags/ar");
  await user.click(trigger);
  const search = screen.getByRole("searchbox", { name: "Buscar país" });
  expect(search).toHaveFocus();
  await user.type(search, "mexico");
  expect(screen.getByRole("button", { name: "México +52" })).toBeInTheDocument();
  await user.keyboard("{Escape}");
  expect(search).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();
  await user.click(trigger);
  const reopened = screen.getByRole("searchbox", { name: "Buscar país" });
  await user.type(reopened, "xyz");
  expect(screen.getByRole("status")).toHaveTextContent("No encontramos ese país.");
  await user.clear(reopened);
  await user.type(reopened, "Chile");
  await user.click(screen.getByRole("button", { name: "Chile +56" }));
  const selection = screen.getByRole("button", { name: "País del WhatsApp: Chile (+56)" });
  expect(selection).toHaveTextContent(/^\+56$/);
  expect(selection.querySelector("img")).toHaveAttribute("src", "/flags/cl");
});
