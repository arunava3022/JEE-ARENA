declare namespace Cloudflare {
  interface Env {
    DATABASE_URL: string;
    ARENA_PORTAL: "teacher" | "student";
    ARENA_TEST_USERS?: string;
    ASSETS: Fetcher;
  }
}
