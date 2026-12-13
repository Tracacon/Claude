import "server-only";
import { cookies } from "next/headers";
import { bringPath } from "./bring";

const KEY = "tc_mitbringen";

export async function rememberBring(id: string) {
  if (!bringPath(id)) return;
  (await cookies()).set(KEY, id, {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 1800,
  });
}

export async function takeBring(chooseRoleFirst = false) {
  const jar = await cookies();
  const id = jar.get(KEY)?.value;
  if (chooseRoleFirst && bringPath(id)) return "/rolle";
  if (id) jar.delete(KEY);
  return bringPath(id);
}
