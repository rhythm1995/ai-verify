import { Injectable, type OnModuleInit } from "@nestjs/common";
import { Client } from "minio";
import { readFileSync } from "node:fs";

@Injectable()
export class MinioService implements OnModuleInit {
  private readonly client: Client;
  private readonly bucket = process.env.MINIO_BUCKET ?? "ai-verify";

  constructor() {
    this.client = new Client({
      endPoint: process.env.MINIO_ENDPOINT ?? "localhost",
      port: Number(process.env.MINIO_PORT ?? 9000),
      accessKey: process.env.MINIO_ACCESS_KEY ?? "ai_verify",
      secretKey: process.env.MINIO_SECRET_KEY ?? "ai_verify_dev",
      useSSL: String(process.env.MINIO_USE_SSL ?? "false") === "true",
    });
  }

  async onModuleInit(): Promise<void> {
    try {
      const exists = await this.client.bucketExists(this.bucket);
      if (!exists) await this.client.makeBucket(this.bucket);
    } catch {
      // MinIO optional in P1; bundle falls back to inline rawOutput.
    }
  }

  async uploadText(key: string, data: string): Promise<string | undefined> {
    try {
      await this.client.putObject(this.bucket, key, data);
      const host = `${process.env.MINIO_ENDPOINT ?? "localhost"}:${process.env.MINIO_PORT ?? "9000"}`;
      return `${host}/${this.bucket}/${key}`;
    } catch {
      return undefined;
    }
  }

  /** C14: upload a binary artifact (screenshot/trace zip) by absolute path. */
  async uploadFile(key: string, absPath: string): Promise<string | undefined> {
    try {
      const buf = readFileSync(absPath);
      await this.client.putObject(this.bucket, key, buf);
      const host = `${process.env.MINIO_ENDPOINT ?? "localhost"}:${process.env.MINIO_PORT ?? "9000"}`;
      return `${host}/${this.bucket}/${key}`;
    } catch {
      return undefined;
    }
  }
}
