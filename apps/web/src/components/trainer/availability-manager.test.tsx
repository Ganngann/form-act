import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { AvailabilityManager } from "./availability-manager";
import { vi } from "vitest";

// Mock global fetch
global.fetch = vi.fn();

describe("AvailabilityManager", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (global.fetch as any).mockResolvedValue({
      ok: true,
      json: async () => ({
        defaultAvailableDays: [1, 2, 3, 4, 5],
        unavailabilities: [],
        availabilities: [{ id: "avail-1", date: "2024-06-01T00:00:00.000Z", slot: "AM" }],
        sessions: [],
      }),
    });
    vi.spyOn(window, "alert").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("submits unavailability with endDate", async () => {
    render(<AvailabilityManager trainerId="test-trainer" />);

    // Wait for initial fetch to finish
    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledTimes(1);
    });

    const dateInputs = screen.getAllByLabelText(/Date/i);
    // 0 is Date, 1 is Date de fin (optionnel)
    const startDateInput = dateInputs[0];
    const endDateInput = dateInputs[1];

    fireEvent.change(startDateInput, { target: { value: "2024-05-01" } });
    fireEvent.change(endDateInput, { target: { value: "2024-05-05" } });

    const submitButtons = screen.getAllByRole("button", { name: /Ajouter/i });
    const addUnavailButton = submitButtons[0];
    fireEvent.click(addUnavailButton);

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining("/trainers/test-trainer/unavailability"),
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({
            date: "2024-05-01",
            slot: "ALL_DAY",
            endDate: "2024-05-05",
          }),
        })
      );
    });
  });

  it("shows an alert and does not submit if endDate is before startDate", async () => {
    render(<AvailabilityManager trainerId="test-trainer" />);

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledTimes(1);
    });

    const dateInputs = screen.getAllByLabelText(/Date/i);
    const startDateInput = dateInputs[0];
    const endDateInput = dateInputs[1];

    fireEvent.change(startDateInput, { target: { value: "2024-05-10" } });
    fireEvent.change(endDateInput, { target: { value: "2024-05-05" } });

    const submitButtons = screen.getAllByRole("button", { name: /Ajouter/i });
    const addUnavailButton = submitButtons[0];
    fireEvent.click(addUnavailButton);

    await waitFor(() => {
      expect(window.alert).toHaveBeenCalledWith(
        "La date de fin doit être postérieure ou égale à la date de début."
      );
    });

    // It should not make a second fetch call (POST)
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it("submits exceptional availability", async () => {
    render(<AvailabilityManager trainerId="test-trainer" />);

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledTimes(1);
    });

    const dateInputs = screen.getAllByLabelText(/Date/i);
    // 0 is Date, 1 is Date de fin, 2 is Date for availability
    const availDateInput = dateInputs[2];

    fireEvent.change(availDateInput, { target: { value: "2024-06-01" } });

    const submitButtons = screen.getAllByRole("button", { name: /Ajouter/i });
    const addAvailButton = submitButtons[1]; // Second "Ajouter" button
    fireEvent.click(addAvailButton);

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining("/trainers/test-trainer/exceptional-availability"),
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({
            date: "2024-06-01",
            slot: "ALL_DAY",
          }),
        })
      );
    });
  });

  it("deletes exceptional availability", async () => {
    render(<AvailabilityManager trainerId="test-trainer" />);

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledTimes(1);
    });

    const deleteButtons = screen.getAllByRole("button");
    const deleteAvailButton = deleteButtons.find(b => b.querySelector('svg.text-red-500') && b.closest('.bg-green-50\\/50'));

    if(deleteAvailButton) {
        fireEvent.click(deleteAvailButton);

        await waitFor(() => {
          expect(global.fetch).toHaveBeenCalledWith(
            expect.stringContaining("/trainers/test-trainer/exceptional-availability/avail-1"),
            expect.objectContaining({
              method: "DELETE",
            })
          );
        });
    } else {
        throw new Error("Delete button not found");
    }
  });
});
