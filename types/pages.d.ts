// The check is strict about data and easy about the page: whether an element is
// there, and is an input or a button, is for the tests of the pages to find out.
interface ParentNode {
  querySelector(selectors: string): any;
  querySelectorAll(selectors: string): NodeListOf<any>;
}
interface Element {
  closest(selectors: string): any;
  blur(): void;
}

/** What $() gives. Any property is allowed, and handlers get an event of any kind. */
type AnyElement = { [handler: `on${string}`]: ((e: any) => any) | null; [name: string]: any };

/** A text that follows the language, as T() makes it. */
type Live = () => string;
/** What h() puts in an element. Those that are empty are left out. */
type Child = Node | string | Live | false | null | undefined | Child[];

// ---- The competitors' form

/** What a reload does not lose, in this tab's own storage. */
interface KeptForm {
  comp: string;
  at: Time;
  typed: { [field: string]: string };
  spelling?: "right" | "wrong";
  person?: { wcaUserId: number; name: string };
}
/** A competition of which nothing is known but its ID, when WCA is down. */
type FormCompetition = Partial<WcaCompetition> & { id: string; name: string };

// ---- The staff page

type Status = "wait" | "bad" | "nodoc" | "unsent" | "ok";
/** One line of the list. */
interface Person {
  key: PersonKey;
  name: string;
  /** Empty for someone who is not on WCA's list. */
  wca?: WcaPerson;
  /** Newest first. */
  sent: Submission[];
  last?: Submission;
  check?: Check;
  status: Status;
}
/** What is being written about a person. The kind is the status that saving gives. */
interface Draft { kind: "bad" | "nodoc" | "ok"; reasons: Set<Reason>; remark: Remark; sent?: number }
interface Erasing { comp: StaffCompetition; p: Person; forms: Set<string>; check: boolean }
/** One part of a remark: which detail (empty for the note), and the text about it. */
type Noted = [detail: Live, text: string | undefined];
/** What the parts of the staff page share. */
interface State {
  /** The competition on the screen. */
  comp: StaffCompetition;
  /** What the server has about it. Empty until it has answered. */
  data: Desk | null;
  /** The first-timers on WCA's list, and whether that list has come. */
  wcif: WcaPerson[];
  listed: boolean;
  /** One line for each, made from the two above. */
  people: Person[];
  filter: "all" | Status;
  /** The person on the panel, and which of their forms: 0 is the newest. */
  open: Person | null | undefined;
  version: number;
  /** What is being written about the open person. */
  draft: Draft | null;
  /** What was left unsaved about others. */
  drafts: Map<PersonKey, Draft>;
  /** A result is on its way to the server, so nothing else may load or save. */
  saving: boolean;
}
