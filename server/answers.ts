import { randomBytes } from "node:crypto";
import { createWriteStream } from "node:fs";
import { unlink } from "node:fs/promises";
import path from "node:path";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { crc32 } from "node:zlib";
import type { Request, Response } from "express";
import multer from "multer";
import yauzl from "yauzl";
import { ProblemError, reject } from "./store.ts";

const fileLimit = 8 * 1024 ** 3;
const totalLimit = 20 * 1024 ** 3;

export async function receiveAnswers(req: Request, res: Response, dir: string, ids: string[]) {
	const allowed = new Set(ids.map((id) => id + ".out"));
	const files = new Map<string, string>();
	let received = 0;
	const upload = multer({
		preservePath: true,
		limits: { files: ids.length, fields: 0, parts: ids.length + 1, fileSize: totalLimit + 1 },
		fileFilter(_req, file, cb) {
			if (!allowed.has(file.originalname) && !/^[^/\\]+\.zip$/i.test(file.originalname))
				return cb(new ProblemError(400, "文件名与本题要求不符"));
			cb(null, true);
		},
		storage: {
			_handleFile(_req, file, done) {
				const target = path.join(dir, randomBytes(16).toString("hex"));
				const limit = allowed.has(file.originalname) ? fileLimit : totalLimit;
				let size = 0;
				const meter = new Transform({
					transform(chunk: Buffer, _encoding, cb) {
						size += chunk.length;
						received += chunk.length;
						cb(
							size > limit || received > totalLimit
								? new ProblemError(400, "答案文件超过大小限制")
								: null,
							chunk,
						);
					},
				});
				pipeline(file.stream, meter, createWriteStream(target, { flags: "wx", mode: 0o600 })).then(
					() => done(null, { path: target, size }),
					(e: Error) => done(e),
				);
			},
			_removeFile(_req, file, done) {
				unlink(file.path).then(() => done(null), done);
			},
		},
	}).array("answers", ids.length);
	await new Promise<void>((ok, fail) => upload(req, res, (e) => (e ? fail(e) : ok())));
	const uploads = req.files as Express.Multer.File[] | undefined;
	if (!uploads?.length) reject("请选择答案文件或 ZIP");
	function add(name: string, file: string) {
		if (!allowed.has(name) || files.has(name)) reject("答案文件名重复或与本题要求不符");
		files.set(name, file);
	}
	for (const f of uploads) {
		if (allowed.has(f.originalname)) {
			add(f.originalname, f.path);
			continue;
		}
		if (uploads.length !== 1) reject("请单独上传一个 ZIP");
		const zip = await yauzl
			.openPromise(f.path, { strictFileNames: true })
			.catch(() => reject("无效 ZIP"));
		try {
			if (!zip.entryCount || zip.entryCount > ids.length) reject("ZIP 内文件数量无效");
			let total = 0;
			for await (const e of zip.eachEntry()) {
				const type = (e.externalFileAttributes >>> 16) & 0o170000;
				if (
					(type && type !== 0o100000) ||
					e.isEncrypted() ||
					e.uncompressedSize > fileLimit ||
					(total += e.uncompressedSize) > totalLimit
				)
					reject("ZIP 包含不支持的文件或超过大小限制");
				const target = path.join(dir, randomBytes(16).toString("hex"));
				add(e.fileName, target);
				let bytes = 0,
					crc = 0;
				const meter = new Transform({
					transform(chunk: Buffer, _encoding, cb) {
						bytes += chunk.length;
						crc = crc32(chunk, crc);
						cb(bytes > e.uncompressedSize ? new Error("size") : null, chunk);
					},
				});
				await pipeline(
					await zip.openReadStreamPromise(e),
					meter,
					createWriteStream(target, { flags: "wx", mode: 0o600 }),
				);
				if (bytes !== e.uncompressedSize || crc !== e.crc32) reject("ZIP 文件校验失败");
			}
		} catch (e) {
			if (e instanceof ProblemError) throw e;
			if ((e as NodeJS.ErrnoException).code === "ENOSPC") throw e;
			reject("无法读取答案 ZIP");
		} finally {
			zip.close();
		}
	}
	return files;
}
