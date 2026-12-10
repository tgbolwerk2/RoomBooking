import { globalSettings } from "@adk/fmdapi";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";

import { BookingForm } from "@/components/booking-form";
import type { Booking, DaySchedule, Room } from "@/lib/schedule";
import {
  addDays,
  fetchDaySchedule,
  formatLongDate,
  minutesInDay,
  minutesToTime,
  personName,
  toIsoDate,
} from "@/lib/schedule";

// The layout ADK created for this app holds one web viewer named `web`.
globalSettings.setWebViewerName("web");

const SLOT = 30;
const ROW_HEIGHT = 36;
const DEFAULT_FIRST = 8 * 60;
const DEFAULT_LAST = 18 * 60;

/** The visible hours: 08:00–18:00, widened to show any booking outside them. */
const visibleRange = (schedule: DaySchedule | undefined, day: string) => {
  let first = DEFAULT_FIRST;
  let last = DEFAULT_LAST;
  for (const booking of schedule?.bookings ?? []) {
    first = Math.min(first, minutesInDay(booking.start, day));
    last = Math.max(last, minutesInDay(booking.end, day));
  }
  return {
    first: Math.floor(first / SLOT) * SLOT,
    last: Math.ceil(last / SLOT) * SLOT,
  };
};

interface Slot {
  room: Room;
  startMinutes: number;
}

const BookingBlock = ({
  booking,
  day,
  first,
}: {
  booking: Booking;
  day: string;
  first: number;
}) => {
  const start = minutesInDay(booking.start, day);
  const end = minutesInDay(booking.end, day);
  const top = ((start - first) / SLOT) * ROW_HEIGHT;
  const height = Math.max(((end - start) / SLOT) * ROW_HEIGHT, ROW_HEIGHT / 2);
  const who = personName(booking.firstName, booking.lastName);
  const times = `${booking.start.slice(11, 16)}–${booking.end.slice(11, 16)}`;

  return (
    <div
      className="bg-brand absolute inset-x-1 z-10 overflow-hidden rounded-md px-2 py-1 text-white shadow-sm"
      style={{ height: height - 2, top: top + 1 }}
      title={`${booking.title || "Booked"} · ${who} · ${times}`}
    >
      <p className="truncate text-xs font-semibold">
        {booking.title || "Booked"}
      </p>
      <p className="truncate text-[11px] text-white/80">
        {who} · {times}
      </p>
    </div>
  );
};

const RoomColumn = ({
  room,
  bookings,
  day,
  first,
  slots,
  onPick,
}: {
  room: Room;
  bookings: Booking[];
  day: string;
  first: number;
  slots: number[];
  onPick: (slot: Slot) => void;
}) => {
  const isTaken = (slotStart: number) =>
    bookings.some(
      (booking) =>
        minutesInDay(booking.start, day) < slotStart + SLOT &&
        minutesInDay(booking.end, day) > slotStart
    );

  return (
    <div className="relative border-l border-slate-200">
      {slots.map((slotStart) =>
        isTaken(slotStart) ? (
          <div
            className="border-b border-slate-200"
            key={slotStart}
            style={{ height: ROW_HEIGHT }}
          />
        ) : (
          <button
            aria-label={`Book ${room.name} at ${minutesToTime(slotStart)}`}
            className="group hover:bg-brand/10 focus-visible:ring-brand block w-full border-b border-slate-200 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-inset"
            key={slotStart}
            onClick={() => onPick({ room, startMinutes: slotStart })}
            style={{ height: ROW_HEIGHT }}
            type="button"
          >
            <span className="text-brand invisible pl-2 text-xs font-medium group-hover:visible">
              + {minutesToTime(slotStart)}
            </span>
          </button>
        )
      )}
      {bookings.map((booking) => (
        <BookingBlock
          booking={booking}
          day={day}
          first={first}
          key={booking.id}
        />
      ))}
    </div>
  );
};

const App = () => {
  const queryClient = useQueryClient();
  // Read on first render and again whenever Today is clicked, so a window
  // left open past midnight catches up.
  const [today, setToday] = useState(() => toIsoDate(new Date()));
  const [day, setDay] = useState(today);
  const [picked, setPicked] = useState<Slot | null>(null);

  const scheduleQuery = useQuery({
    queryFn: () => fetchDaySchedule(day),
    queryKey: ["day-schedule", day] as const,
  });
  const schedule = scheduleQuery.data;
  const { first, last } = visibleRange(schedule, day);
  const slots: number[] = [];
  for (let minutes = first; minutes < last; minutes += SLOT) {
    slots.push(minutes);
  }
  const rooms = schedule?.rooms ?? [];

  const navButton =
    "inline-flex items-center gap-1 rounded-md border border-white/25 px-3 py-1.5 text-sm font-medium text-white hover:bg-white/10";

  return (
    <main className="bg-canvas flex min-h-screen flex-col text-slate-900">
      <header className="bg-brand flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-white">
        <div>
          <p className="text-xs font-medium tracking-wide text-white/70 uppercase">
            Room bookings
          </p>
          <h1 className="text-lg font-semibold">{formatLongDate(day)}</h1>
        </div>
        <nav className="flex items-center gap-2">
          <button
            className={navButton}
            onClick={() => setDay(addDays(day, -1))}
            type="button"
          >
            <ChevronLeft aria-hidden className="size-4" />
            Previous day
          </button>
          <button
            className={navButton}

            onClick={() => {
              const now = toIsoDate(new Date());
              setToday(now);
              setDay(now);
            }}
            type="button"
          >
            Today
          </button>
          <button
            className={navButton}
            onClick={() => setDay(addDays(day, 1))}
            type="button"
          >
            Next day
            <ChevronRight aria-hidden className="size-4" />
          </button>
        </nav>
      </header>

      <section className="flex-1 overflow-auto p-4">
        {scheduleQuery.isError ? (
          <p
            className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            role="alert"
          >
            {scheduleQuery.error instanceof Error
              ? scheduleQuery.error.message
              : "Could not load the bookings."}
          </p>
        ) : null}

        {scheduleQuery.isPending ? (
          <p className="text-sm text-slate-500">Loading bookings…</p>
        ) : null}

        {schedule && rooms.length === 0 ? (
          <p className="text-sm text-slate-500">There are no rooms yet.</p>
        ) : null}

        {schedule && rooms.length > 0 ? (
          <div
            className="grid min-w-fit overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm"
            style={{
              gridTemplateColumns: `4rem repeat(${rooms.length}, minmax(9rem, 1fr))`,
            }}
          >
            <div className="sticky top-0 z-10 border-b border-slate-200 bg-slate-100" />
            {rooms.map((room) => (
              <div
                className="sticky top-0 z-10 border-b border-l border-slate-200 bg-slate-100 px-3 py-2"
                key={room.id}
              >
                <p className="truncate text-sm font-semibold">{room.name}</p>
                <p className="truncate text-xs text-slate-500">
                  {room.capacity === "" ? "" : `${room.capacity} seats · `}
                  {room.location}
                </p>
              </div>
            ))}

            <div>
              {slots.map((slotStart) => (
                <div
                  className="border-b border-slate-200 pr-2 text-right text-xs text-slate-500"
                  key={slotStart}
                  style={{ height: ROW_HEIGHT }}
                >
                  <span className="relative top-1">
                    {minutesToTime(slotStart)}
                  </span>
                </div>
              ))}
            </div>
            {rooms.map((room) => (
              <RoomColumn
                bookings={schedule.bookings.filter(
                  (booking) => booking.roomId === room.id
                )}
                day={day}
                first={first}
                key={room.id}
                onPick={setPicked}
                room={room}
                slots={slots}
              />
            ))}
          </div>
        ) : null}
      </section>

      {picked && schedule ? (
        <BookingForm
          date={day}
          onBooked={() => {
            setPicked(null);
            queryClient.invalidateQueries({ queryKey: ["day-schedule", day] });
          }}
          onClose={() => setPicked(null)}
          people={schedule.people}
          room={picked.room}
          startMinutes={picked.startMinutes}
        />
      ) : null}
    </main>
  );
};

export default App;
