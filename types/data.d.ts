// The shape of everything that the server and the pages give each other, and of
// what we read from WCA. `npm run check` compares the code with it. Nothing in
// this folder is part of the live site.
//
// Two things it cannot know: whether a column in an SQL text exists, and whether
// WCA still answers like this. The tests and the live site show those.

/** A day like "2027-01-24". */
type Day = string;
/** Unix time in milliseconds. */
type Time = number;
/** `u<WCA user ID>`, or `s<submission ID>` for someone who is not on WCA's list. */
type PersonKey = string;
/** The English of a text on the site, as in public/lang/th.js. */
type TextKey = keyof typeof import("../public/lang/th.js").TEXTS;
/** A text in English, and by code in the other language of the site. */
type Both = { en: string } & Partial<Record<string, string>>;
/** A guide for first-time competitors on another site. */
interface Guide { kind: "video" | "pdf" | "page"; url: string }

// ---- What the server answers

/** Every answer that is not a success. */
interface Problem { error: string }

/** GET /api/staff/me */
interface Me {
  name: string;
  /** Signed in with a helper's code. */
  code: boolean;
  competitions: StaffCompetition[];
}
interface StaffCompetition { id: string; name: string; end: Day }

/** GET /api/staff/competitions/:id. Managers get the helpers, helpers the birth dates. */
interface Desk {
  manager: boolean;
  delegate: boolean;
  deletedOn: Day;
  submissions: Submission[];
  checks: Check[];
  helpers?: Helper[];
  birthdates?: Birthdate[];
  /** For delegates only. */
  deletions?: Deletion[];
}
interface Submission {
  id: string;
  /** null for someone who did not find their name. */
  userId: number | null;
  wcaName: string;
  docName: string;
  /** Managers only, like the phone number. */
  email?: string;
  phone?: string;
  at: Time;
}
type CheckStatus = "ok" | "bad";
type Reason = "name" | "country" | "birthdate" | "other" | "nodoc";
/** Those that are one of the details in WCA, or something else. */
type Detail = Exclude<Reason, "nodoc">;
/** The text about each detail, and a note that belongs to none. */
type Remark = { [key in Detail | "note"]?: string };
interface Check { person: PersonKey; status: CheckStatus; reasons: Reason[]; remark: Remark; at: Time; by: string }
interface Helper {
  /** Negative for someone with a code. */
  userId: number;
  name: string;
  wcaId: string | null;
  by: string;
  codeUntil: Time | null;
  signedIn: Time | null;
}
interface Birthdate { userId: number; birthdate: Day }
interface Deletion {
  id: string;
  person: PersonKey;
  name: string | null;
  forms: number;
  /** 0 or 1. */
  withCheck: number;
  by: string;
  at: Time;
  deleteAt: Time;
}
/** The answer to POST …/helpers with a name, and to POST …/code. */
interface MadeCode { code: string; link: string; qr: string }
/** The answer to POST …/deletions. */
interface MadeDeletion { id: string; deleteAt: Time }

// ---- What the pages send. The server reads these as Unchecked<…>.

/** The names are known, but anyone can send anything: check each value. */
type Unchecked<T> = { [key in keyof T]?: unknown };

/** PUT …/checks. Without a status the result is taken back. */
interface CheckRequest { person: PersonKey; status: CheckStatus | null; reasons?: Reason[]; remark?: Remark }
/** POST …/deletions */
interface DeletionRequest { person: PersonKey; forms: string[]; withCheck: boolean }
/** POST …/helpers: a WCA account, or a name for someone without one. */
interface HelperRequest { userId?: number; name?: string }
/** PUT …/birthdates */
type BirthdatesRequest = [userId: number, birthdate: Day][];
/** POST /auth/code */
interface CodeRequest { code: string }
/** The fields of POST /api/submissions, which is a form and not JSON. */
type SubmissionField = "competition" | "userId" | "wcaName" | "docName" | "email" | "phone" | "photo";

// ---- Inside the server

/** What the encrypted cookie holds. Helpers with a code have a negative id and no token. */
interface Session { id: number; name: string; token?: string; exp: Time }
interface LoginState { state: string; c: string; exp: Time }
interface Access extends Session { manager: boolean; delegate: boolean }
/** A check as the database has it: the reasons with commas, the remark as JSON or empty. */
interface CheckRow extends Omit<Check, "reasons" | "remark"> { reasons: string; remark: string }
/** A row of the table competitions. */
interface CompetitionRow { id: string; name: string; end_date: Day; refreshed_at: Time; alerted?: number }

// ---- From WCA: only what we use

interface WcaCompetition {
  id: string;
  name: string;
  city: string;
  country_iso2: string;
  start_date: Day;
  end_date: Day;
  cancelled_at: string | null;
  /** Whether people can register at the venue. Only in the answer about one competition. */
  on_the_spot_registration?: boolean | null;
  /** When registration on WCA ends, in UTC. */
  registration_close?: string | null;
  /** Where the results appear: "internal" is WCA's own site. There may be others. */
  scoretaking_software?: string | null;
  delegates?: { id: number; delegate_status?: string | null }[];
  organizers?: { id: number }[];
}
interface WcaUser { id: number; name: string; wca_id: string | null; country_iso2: string }
interface WcaPerson {
  name: string;
  wcaUserId: number;
  /** Their number at this competition. */
  registrantId?: number | null;
  wcaId: string | null;
  countryIso2: string;
  /** Their groups. Empty until these are made. */
  assignments?: unknown[];
  /** Only in the private WCIF, for managers. */
  birthdate?: Day;
  registration?: { status: string; isCompeting?: boolean } | null;
}
interface Wcif { persons: WcaPerson[] }
