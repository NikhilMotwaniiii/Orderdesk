import { mkdir, readFile, writeFile, unlink, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { inject, injectable } from 'inversify';
import { CommonTypes } from '../common-module/types';
import type { Config } from '../../config/config';
export interface StorageProviderInterface {
  put(key: string, data: Buffer): Promise<void>;
  get(key: string): Promise<Buffer>;
  remove(key: string): Promise<void>;
  expiredKeys(before: Date): Promise<string[]>;
}
@injectable()
export class LocalStorageProvider implements StorageProviderInterface {
  private readonly directory: string;
  constructor(@inject(CommonTypes.config) config: Config) {
    this.directory = path.resolve(config.EVIDENCE_DIRECTORY);
  }
  private file(key: string) {
    if (!/^[a-f0-9-]{36}\.webp$/.test(key)) throw new Error('Invalid generated storage key');
    return path.join(this.directory, key);
  }
  async put(key: string, data: Buffer) {
    await mkdir(this.directory, { recursive: true });
    await writeFile(this.file(key), data, { flag: 'wx' });
  }
  get(key: string) {
    return readFile(this.file(key));
  }
  async remove(key: string) {
    try {
      await unlink(this.file(key));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
    }
  }
  async expiredKeys(before: Date) {
    await mkdir(this.directory, { recursive: true });
    const files = await readdir(this.directory);
    const expired: string[] = [];
    for (const key of files)
      if (/^[a-f0-9-]{36}\.webp$/.test(key) && (await stat(this.file(key))).mtime < before)
        expired.push(key);
    return expired;
  }
}
