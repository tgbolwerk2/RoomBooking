import { useMutation } from "@tanstack/react-query";
import { X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import type { FormEvent } from "react";

import type { Person, Room } from "@/lib/schedule";
import {
  bookRoom,
  formatLongDate,
  minutesToTime,
  personName,
} from "@/lib/schedule";

const SLOT = 30;
const DAY_END = 24 * 60;

interface BookingFormProps {
  room: Room;
  date: string;
  startMinutes: number;
  people: Person[];
  onClose: () => void;
  onBooked: () => void;
}

export const BookingForm = ({
  room,
  date,
  startMinutes,
  people,
  onClose,
  onBooked,
}: BookingFormProps) => {
  const id = useId();
  const [personId, setPersonId] = useState("");
  const [title, setTitle] = useState("");
  const [start, setStart] = useState(startMinutes);
  const [end, setEnd] = useState(startMinutes + SLOT);
  const [refusal, setRefusal] = useState("");
  const firstFieldRef = useRef<HTMLSelectElement>(null);

  useEffect(() => {
    firstFieldRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const mutation = useMutation({
    mutationFn: bookRoom,
    onError: (error) => {
      setRefusal(
        error instanceof Error ? error.message : "The booking failed."
      );
    },
    onSuccess: (result) => {
      if (result?.errorCode === 0) {
        onBooked();
        return;
      }
      // The script refused the booking: show its own reason.
      setRefusal(result?.message || "FileMaker refused the booking.");
    },
  });

  const startOptions: number[] = [];
  for (let minutes = 0; minutes < DAY_END; minutes += SLOT) {
    startOptions.push(minutes);
  }
  const endOptions: number[] = [];
  for (let minutes = start + SLOT; minutes <= DAY_END; minutes += SLOT) {
    endOptions.push(minutes);
  }

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    setRefusal("");
    mutation.mutate({
      date,
      endTime: minutesToTime(end),
      personId,
      roomId: room.id,
      startTime: minutesToTime(start),
      title,
    });
  };

  const fieldClass =
    "w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30";

  return (
    <dialog
      aria-labelledby={`${id}-title`}
      className="fixed inset-0 z-20 m-0 flex h-full max-h-none w-full max-w-none items-center justify-center bg-slate-900/40 p-4"
      open
    >
      <form
        className="w-full max-w-sm overflow-hidden rounded-xl bg-white shadow-xl"
        onSubmit={onSubmit}
      >
        <header className="bg-brand flex items-start justify-between gap-4 px-5 py-4 text-white">
          <div>
            <h2 className="text-base font-semibold" id={`${id}-title`}>
              Book {room.name}
            </h2>
            <p className="text-sm text-white/75">{formatLongDate(date)}</p>
          </div>
          <button
            aria-label="Close"
            className="rounded p-1 text-white/80 hover:bg-white/10 hover:text-white"
            onClick={onClose}
            type="button"
          >
            <X aria-hidden className="size-4" />
          </button>
        </header>

        <div className="space-y-4 px-5 py-5">
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-sm font-medium text-slate-700">
              From
              <select
                className={`${fieldClass} mt-1`}
                onChange={(event) => {
                  const next = Number(event.target.value);
                  setStart(next);
                  if (end <= next) {
                    setEnd(next + SLOT);
                  }
                }}
                value={start}
              >
                {startOptions.map((minutes) => (
                  <option key={minutes} value={minutes}>
                    {minutesToTime(minutes)}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm font-medium text-slate-700">
              To
              <select
                className={`${fieldClass} mt-1`}
                onChange={(event) => setEnd(Number(event.target.value))}
                value={end}
              >
                {endOptions.map((minutes) => (
                  <option key={minutes} value={minutes}>
                    {minutesToTime(minutes)}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="block text-sm font-medium text-slate-700">
            Booked by
            <select
              className={`${fieldClass} mt-1`}
              onChange={(event) => setPersonId(event.target.value)}
              ref={firstFieldRef}
              required
              value={personId}
            >
              <option disabled value="">
                Choose a person
              </option>
              {people.map((person) => (
                <option key={person.id} value={person.id}>
                  {personName(person.firstName, person.lastName)}
                </option>
              ))}
            </select>
          </label>

          <label className="block text-sm font-medium text-slate-700">
            What is it for?
            <input
              className={`${fieldClass} mt-1`}
              maxLength={100}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="e.g. Team meeting"
              value={title}
            />
          </label>

          {refusal ? (
            <p
              className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
              role="alert"
            >
              {refusal}
            </p>
          ) : null}
        </div>

        <footer className="flex justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3">
          <button
            className="rounded-md px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-200"
            onClick={onClose}
            type="button"
          >
            Cancel
          </button>
          <button
            className="bg-brand hover:bg-brand/90 rounded-md px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
            disabled={mutation.isPending}
            type="submit"
          >
            {mutation.isPending ? "Booking…" : "Book room"}
          </button>
        </footer>
      </form>
    </dialog>
  );
};
