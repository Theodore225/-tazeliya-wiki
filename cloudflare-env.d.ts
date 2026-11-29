declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    MASK_OWNER_EMAIL?: string;
    BUCKET?: R2Bucket;
  }
}
