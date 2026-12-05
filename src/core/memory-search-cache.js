'use strict';

const TTL_MS = 3 * 60 * 1000;
const MAX_ENTRIES = 2000;
const SWEEP_INTERVAL_MS = 30 * 1000;

class MemorySearchCache {
  constructor() {
    this.entries = new Map();
    this.cleanupTimer = setInterval(() => this.removeExpired(), SWEEP_INTERVAL_MS);
    this.cleanupTimer.unref?.();
  }

  /** Truy vấn chỉ SELECT kết quả tìm kiếm mới được đưa vào cache. */
  static laTruyVanTimKiem(sql) {
    return /^\s*SELECT\b/i.test(sql) && /\bLIKE\b/i.test(sql);
  }

  taoKhoa(sql, params) {
    const chuanHoa = (value) => {
      if (Array.isArray(value)) return value.map(chuanHoa);
      if (value && typeof value === 'object' && !(value instanceof Date) && !Buffer.isBuffer(value)) {
        return Object.fromEntries(Object.keys(value).sort().map((key) => [key, chuanHoa(value[key])]));
      }
      if (value instanceof Date) return value.toISOString();
      if (Buffer.isBuffer(value)) return value.toString('base64');
      return value;
    };
    return JSON.stringify([sql, chuanHoa(params)]);
  }

  get(key) {
    const entry = this.entries.get(key);
    if (!entry) return { hit: false };
    if (entry.expiresAt <= Date.now()) {
      this.entries.delete(key);
      return { hit: false };
    }
    // Đưa lên cuối Map để loại mục ít được dùng trước khi chạm giới hạn.
    this.entries.delete(key);
    this.entries.set(key, entry);
    return { hit: true, value: structuredClone(entry.value) };
  }

  set(key, value) {
    this.removeExpired();
    if (this.entries.has(key)) this.entries.delete(key);
    while (this.entries.size >= MAX_ENTRIES) {
      this.entries.delete(this.entries.keys().next().value);
    }
    this.entries.set(key, { value: structuredClone(value), expiresAt: Date.now() + TTL_MS });
  }

  removeExpired() {
    const now = Date.now();
    for (const [key, entry] of this.entries) {
      if (entry.expiresAt <= now) this.entries.delete(key);
    }
  }

  clear() {
    this.entries.clear();
  }
}

module.exports = new MemorySearchCache();
