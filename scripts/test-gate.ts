import { randomBytes } from "node:crypto";
import { POST as unlock } from "../src/app/api/unlock/route";
import { POST as signOut } from "../src/app/api/sign-out/route";
import { GET as session } from "../src/app/api/session/route";
import { middleware } from "../src/middleware";
import { NextRequest } from "next/server";
import { SESSION_COOKIE, sessionOwnerId } from "../src/lib/gate";
import { requireViewer } from "../src/lib/auth";

function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(msg);
}

function cookieFrom(response: Response): string {
  const header = response.headers.get("set-cookie") ?? "";
  const match = header.match(new RegExp(`${SESSION_COOKIE}=([^;]*)`));
  return match?.[1] ?? "";
}

function request(path: string, init?: RequestInit & { cookie?: string }) {
  const headers = new Headers(init?.headers);
  if (init?.cookie) headers.set("cookie", `${SESSION_COOKIE}=${init.cookie}`);
  return new Request(`http://localhost${path}`, { ...init, headers });
}

async function main() {
  const previous = process.env.TRAINER_APP_PASSWORD;
  delete process.env.TRAINER_APP_PASSWORD;

  const lockedPage = middleware(new NextRequest("http://localhost/"));
  assert(lockedPage.status === 307 || lockedPage.status === 302, "locked page redirects");
  assert((lockedPage.headers.get("location") ?? "").includes("/unlock"), "locked page goes to unlock");

  const lockedApi = middleware(new NextRequest("http://localhost/api/session"));
  assert(lockedApi.status === 401, "locked api rejects");

  const unsetUnlock = await unlock(
    request("/api/unlock", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ password: "anything" }),
    }),
  );
  assert(unsetUnlock.status === 401, "unset secret rejects unlock");
  assert(!cookieFrom(unsetUnlock), "unset secret sets no cookie");

  const unsetSession = await session(request("/api/session"));
  assert(unsetSession.status === 401, "unset secret keeps session locked");

  const password = randomBytes(18).toString("base64url");
  process.env.TRAINER_APP_PASSWORD = password;

  const wrong = await unlock(
    request("/api/unlock", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ password: `${password}-wrong` }),
    }),
  );
  assert(wrong.status === 401, "wrong password rejected");
  assert(!cookieFrom(wrong), "wrong password sets no cookie");

  const unlocked = await unlock(
    request("/api/unlock", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ password }),
    }),
  );
  assert(unlocked.status === 200, "valid password unlocks");
  const setCookie = unlocked.headers.get("set-cookie") ?? "";
  assert(setCookie.includes("HttpOnly"), "cookie is httpOnly");
  assert(setCookie.includes("SameSite=Lax"), "cookie is SameSite=Lax");
  assert(setCookie.includes("Secure"), "cookie is Secure");
  assert(setCookie.includes(`Max-Age=${60 * 60 * 24 * 30}`), "cookie lasts 30 days");
  const token = cookieFrom(unlocked);
  assert(token.startsWith("v1."), "valid password sets session cookie");
  const owner = await sessionOwnerId(token);
  assert(owner?.startsWith("session:"), "session cookie carries its own owner");

  const second = await unlock(
    request("/api/unlock", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ password }),
    }),
  );
  const secondOwner = await sessionOwnerId(cookieFrom(second));
  assert(secondOwner && secondOwner !== owner, "each unlock gets a separate owner");

  const open = await session(request("/api/session", { cookie: token }));
  assert(open.status === 200, "session cookie unlocks api");
  const payload = (await open.json()) as { players?: { name: string }[] };
  const names = (payload.players ?? []).map((player) => player.name);
  assert(names.includes("Jesse Burrell"), "unlocked session lists Jesse Burrell");
  assert(names.includes("Jesse Kertland"), "unlocked session lists Jesse Kertland");
  assert(names.includes("Stephanie"), "unlocked session lists Stephanie");

  const lockedViewer = await requireViewer(request("/api/session"));
  assert(lockedViewer instanceof Response && lockedViewer.status === 401, "missing session stays locked");

  const signedOut = await signOut();
  const cleared = signedOut.headers.get("set-cookie") ?? "";
  assert(cleared.includes("Max-Age=0"), "sign-out clears cookie");

  const relocked = await session(request("/api/session"));
  assert(relocked.status === 401, "sign-out re-locks");

  if (previous === undefined) delete process.env.TRAINER_APP_PASSWORD;
  else process.env.TRAINER_APP_PASSWORD = previous;

  console.log("gate tests passed");
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
