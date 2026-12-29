// A stand-in for the WCA website, with made-up people. Like the real one, it
// answers a request for the private WCIF from someone who does not manage the
// competition with 200 and the public WCIF. Both have the same address.
import { createServer } from "node:http";
import { COUNTRY } from "../public/config.js";
import { addDays, today } from "../src/dates.js";

const as = (delegate_status, id, name) => ({ id, name, delegate_status });
const comp = (id, name, start, end, country = COUNTRY) => ({
  id, name, start_date: start, end_date: end, city: "Test City", country_iso2: country, cancelled_at: null, scoretaking_software: "internal",
  on_the_spot_registration: false, registration_close: `${addDays(start, -3)}T13:00:00.000Z`,
  delegates: [as("junior_delegate", 1, "Test Delegate"), as("trainee_delegate", 5, "Test Trainee")], organizers: [{ id: 4, name: "Test Organizer" }],
});
export const competitions = [
  comp("TestCubeOpen", "Test Cube Open", today(), addDays(today(), 1)),
  comp("OtherTestOpen", "Other Test Open", addDays(today(), 7), addDays(today(), 7)),
  comp("FinishedTestOpen", "Finished Test Open", addDays(today(), -10), addDays(today(), -9)),
  comp("ForeignTestOpen", "Foreign Test Open", today(), today(), COUNTRY === "JP" ? "TH" : "JP"),
];
// Someone else's competition: only the outsider has to do with it.
Object.assign(competitions[1], { delegates: [], organizers: [{ id: 2, name: "Test Outsider" }] });
const users = {
  delegate: { id: 1, name: "Test Delegate", manages: ["TestCubeOpen", "FinishedTestOpen", "ForeignTestOpen"] },
  helper: { id: 3, name: "Test Helper", manages: [] },
  organizer: { id: 4, name: "Test Organizer", manages: ["TestCubeOpen", "FinishedTestOpen"] },
  trainee: { id: 5, name: "Test Trainee", manages: ["TestCubeOpen"] },
  outsider: { id: 2, name: "Test Outsider", manages: ["OtherTestOpen"] },
};
const person = (n, more) => ({
  name: `Test Newcomer ${n}`, wcaUserId: 100 + n, registrantId: n, assignments: n === 1 ? [{ activityId: 1, assignmentCode: "competitor" }] : [], wcaId: null, countryIso2: n === 3 ? "SG" : "TH", gender: "o",
  registration: { status: "accepted", isCompeting: true }, birthdate: `201${n}-0${n}-1${n}`, email: `n${n}@example.com`, ...more,
});
const persons = [
  person(1, { name: "Test Newcomer 1 (ผู้แข่งทดสอบ 1)" }), person(2), person(3), person(4), person(5),
  person(6, { name: "Test Returning", wcaId: "2020TEST01" }),
  person(7, { name: "Test Pending", registration: { status: "pending", isCompeting: true } }),
];
const wcif = (id, authorized) => ({
  formatVersion: "2.2",
  id,
  persons: persons
    .filter((p) => authorized || p.registration.status === "accepted")
    .map(({ birthdate, email, ...p }) => (authorized ? { ...p, birthdate, email } : p)),
});

export function mockWca(port) {
  let as = "delegate";
  let down = false, filters = true;
  const switches = new Map(), messages = [], wcifs = [];
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    const send = (data, status = 200) => res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(data));
    if (switches.has(url.pathname)) {
      as = switches.get(url.pathname);
      return send({ signedInAs: users[as].name });
    }
    // Stands in for Discord as well.
    if (url.pathname === "/discord") {
      let body = "";
      for await (const part of req) body += part;
      messages.push(JSON.parse(body));
      return res.writeHead(204).end();
    }
    if (url.pathname === "/messages") return send(messages);
    if (down) return send({}, 503);
    const token = req.headers.authorization?.replace("Bearer token-", "");
    if (token && !users[token]) return send({ error: "bad token" }, 401);
    if (url.pathname === "/oauth/authorize") {
      const back = new URL(url.searchParams.get("redirect_uri"));
      back.searchParams.set("code", "code-" + as);
      back.searchParams.set("state", url.searchParams.get("state"));
      return res.writeHead(302, { Location: back.href }).end();
    }
    if (url.pathname === "/oauth/token") {
      let body = "";
      for await (const part of req) body += part;
      const form = new URLSearchParams(body);
      if (form.get("client_secret") !== "test-client-secret") return send({}, 401);
      return send({ access_token: form.get("code").replace("code-", "token-"), expires_in: 7200 });
    }
    const wcaUser = ({ id, name }) => ({ id, name, wca_id: id === 3 ? null : `2020TEST0${id}`, country_iso2: "TH" });
    if (url.pathname === "/api/v0/search/users") {
      const q = url.searchParams.get("q").toLowerCase();
      return send({ result: Object.values(users).map(wcaUser).filter((u) => `${u.name} ${u.wca_id}`.toLowerCase().includes(q)) });
    }
    if (url.pathname.startsWith("/api/v0/users/")) {
      const found = Object.values(users).find((u) => u.id === Number(url.pathname.split("/").pop()));
      return found ? send({ user: wcaUser(found) }) : send({}, 404);
    }
    if (url.pathname === "/api/v0/me") return send({ me: users[token] });
    if (url.pathname === "/api/v0/competitions") {
      if (url.searchParams.has("managed_by_me")) return send(competitions.filter((c) => !filters || users[token].manages.includes(c.id)));
      return send(competitions.filter((c) => c.end_date >= url.searchParams.get("ongoing_and_future") && c.country_iso2 === url.searchParams.get("country_iso2")));
    }
    const [, id, rest = ""] = /^\/api\/v0\/competitions\/(\w+)(.*)$/.exec(url.pathname) ?? [];
    const c = competitions.find((x) => x.id === id);
    if (!c) return send({ error: "not found" }, 404);
    if (rest === "") return send(c);
    if (rest !== "/wcif/version/2") return send({ error: "not found" }, 404);
    wcifs.push({ address: req.url, token });
    return send(wcif(id, !!users[token]?.manages.includes(id)));
  }).listen(port, "127.0.0.1");
  return { signInAs: (who) => (as = who), on: (path, who) => switches.set(path, who), messages, wcifs, goDown: (now) => (down = now), stopFiltering: (now) => (filters = !now), close: () => server.close() };
}
