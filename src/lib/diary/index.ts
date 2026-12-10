import { formatLocalDateString, getLocalDateString } from "../date";

export type DiaryEntryMeta = {
  entry_date: string;
  mood: number | null;
  content_length: number;
  word_count: number;
  excerpt: string;
};

export type DiaryMonthCell = string | null;

export function appendQuickNote(
  content: string,
  text: string,
  now: Date = new Date()
): string {
  const note = text.trim();
  if (!note) return content;

  const time = `${String(now.getHours()).padStart(2, "0")}:${String(
    now.getMinutes()
  ).padStart(2, "0")}`;
  const previous = content.trimEnd();
  return previous.trim()
    ? `${previous}\n[${time}] ${note}`
    : `[${time}] ${note}`;
}

export function countWords(content: string): number {
  return content.match(/\S+/gu)?.length ?? 0;
}

export function hasContent(content: string): boolean {
  return content.trim().length > 0;
}

function shiftDate(dateKey: string, amount: number): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const date = new Date(year, month, day, 12);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month ||
    date.getDate() !== day
  ) {
    return null;
  }
  date.setDate(date.getDate() + amount);
  return formatLocalDateString(date);
}

export function getDiaryStreak(dates: string[], today: string): number {
  const writtenDates = new Set(dates.filter((date) => shiftDate(date, 0)));
  let date = writtenDates.has(today) ? today : shiftDate(today, -1);
  let streak = 0;
  while (date && writtenDates.has(date)) {
    streak += 1;
    date = shiftDate(date, -1);
  }
  return streak;
}

export function buildMonthGrid(
  year: number,
  month: number
): DiaryMonthCell[][] {
  const firstDay = new Date(year, month, 1, 12);
  const startOffset = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0, 12).getDate();
  const cells: DiaryMonthCell[] = Array.from({ length: 42 }, (_, index) => {
    const day = index - startOffset + 1;
    if (day < 1 || day > daysInMonth) return null;
    return getLocalDateString(new Date(year, month, day, 12));
  });
  return Array.from({ length: 6 }, (_, week) =>
    cells.slice(week * 7, week * 7 + 7)
  );
}

export function escapeLikePattern(query: string): string {
  return query.replace(/[\\%_]/g, "\\$&");
}
