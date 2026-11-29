import type { Response } from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { reject } from "./store.ts";
export const dist = fileURLToPath(new URL("../dist/", import.meta.url));
export function page(res: Response, name: string, data: object) {
	if (res.req.baseUrl === "/api")
		return res.json({ page: name, data, token: res.locals.session.token, user: res.locals.g.user });
	return res.sendFile(path.join(dist, "index.html"));
}
export function logged(res: Response): number {
	return res.locals.g.user?.id ?? reject("请先登录", 401);
}

export function externalViewer(res: Response): boolean {
	const user = res.locals.g.user;
	return !user || (!!user.external && !user.admin);
}
