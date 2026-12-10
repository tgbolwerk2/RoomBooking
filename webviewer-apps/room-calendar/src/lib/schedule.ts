import { fmFetch } from "@adk/fmdapi";

// The two FileMaker scripts this app calls. Their names carry their signature,
// so a rename in FileMaker must be made here too.
export const GET_DAY_SCHEDULE_SCRIPT = "Get Day Schedule ( date )";
export const BOOK_ROOM_SCRIPT =
  "Book Room ( roomId ; personId ; date ; startTime ; endTime ; title )";

export interface Room {
  id: string;
  name: string;
  capacity: number | "";
  location: string;
}

export interface Person {
  id: string;
  firstName: string;
  lastName: string;
}

export interface Booking {
  id: string;
  roomId: string;
  personId: string;
  title: string;
  /** "YYYY-MM-DD HH:MM:SS", as FileMaker's ExecuteSQL returns it */
  start: string;
  end: string;
  firstName: string;
  lastName: string;
}

export interface DaySchedule {
  date: string;
  rooms: Room[];
  people: Person[];
  bookings: Booking[];
}

/** Every script in the file exits with this shape; errorCode 0 is success. */
export interface ScriptResult<T> {
  errorCode: number;
  message: string;
  data: T;
}

export interface BookRoomInput {
  roomId: string;
  personId: string;
  date: string;
  startTime: string;
  endTime: string;
  title: string;
}

export const fetchDaySchedule = async (date: string): Promise<DaySchedule> => {
  const result = await fmFetch<ScriptResult<DaySchedule>>(
    GET_DAY_SCHEDULE_SCRIPT,
    { date }
  );
  if (!result || result.errorCode !== 0) {
    throw new Error(result?.message || "Could not load the bookings.");
  }
  return result.data;
};

export const bookRoom = (input: BookRoomInput) =>
  fmFetch<ScriptResult<{ bookingId?: string; roomName?: string }>>(
    BOOK_ROOM_SCRIPT,
    { ...input }
  );

// ---- Dates and times -------------------------------------------------------
// Dates travel as "YYYY-MM-DD" and times as "HH:MM", in local time, so nothing
// depends on the file's or the computer's date format.

const pad = (value: number) => String(value).padStart(2, "0");

export const toIsoDate = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

export const fromIsoDate = (iso: string) => {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(year, month - 1, day);
};

export const addDays = (iso: string, days: number) => {
  const date = fromIsoDate(iso);
  date.setDate(date.getDate() + days);
  return toIsoDate(date);
};

export const formatLongDate = (iso: string) =>
  fromIsoDate(iso).toLocaleDateString(undefined, {
    day: "numeric",
    month: "long",
    weekday: "long",
    year: "numeric",
  });

/** Minutes after midnight → "HH:MM". 1440 is written "24:00". */
export const minutesToTime = (minutes: number) =>
  `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;

/**
 * Minutes after midnight of `day` for a FileMaker timestamp, clamped to the
 * day, so a booking that starts the day before or ends the day after is drawn
 * from the top or to the bottom of this day.
 */
export const minutesInDay = (timestamp: string, day: string) => {
  const datePart = timestamp.slice(0, 10);
  if (datePart < day) {
    return 0;
  }
  if (datePart > day) {
    return 24 * 60;
  }
  const hours = Number(timestamp.slice(11, 13));
  const minutes = Number(timestamp.slice(14, 16));
  return hours * 60 + minutes;
};

export const personName = (first: string, last: string) =>
  `${first} ${last}`.trim();
